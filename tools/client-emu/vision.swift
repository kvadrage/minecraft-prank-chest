// macOS: swiftc -O vision.swift -o vision
// vision ocr frame.png [locale] | vision check page.json captures-dir goldens-dir
import Foundation
import CoreGraphics
import ImageIO
import Vision

struct InputError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

func loadPNG(_ url: URL, label: String = "image") throws -> CGImage {
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
          CGImageSourceGetType(src) as String? == "public.png",
          let image = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
        throw InputError("Cannot read \(label) PNG: \(url.lastPathComponent)")
    }
    return image
}

// Integer pixels, top-left origin. ADB PNGs represent their rendered orientation.
struct Line: Encodable {
    let text: String
    let rect: [Int]
    let confidence: Float
    var box: CGRect { CGRect(x: rect[0], y: rect[1], width: rect[2], height: rect[3]) }
}

struct OCR: Encodable {
    let width: Int
    let height: Int
    let lines: [Line]
}

func recognize(_ image: CGImage, locale: String) throws -> OCR {
    guard ["en_US", "en_GB", "ru_RU"].contains(locale) else {
        throw InputError("Unsupported OCR locale: \(locale)")
    }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.minimumTextHeight = 0.008 // Include small HUD labels at tablet resolutions.
    request.usesLanguageCorrection = false // Preserve literal localization keys.
    let languages = locale == "ru_RU" ? ["ru-RU", "en-US"] : ["en-US", "ru-RU"]
    let supported = try request.supportedRecognitionLanguages()
    guard languages.allSatisfy(supported.contains) else {
        throw InputError("Vision accurate OCR needs both en-US and ru-RU")
    }
    request.recognitionLanguages = languages
    try VNImageRequestHandler(cgImage: image).perform([request])
    let width = CGFloat(image.width), height = CGFloat(image.height)
    let lines = (request.results ?? []).compactMap { observation -> Line? in
        guard let candidate = observation.topCandidates(1).first else { return nil }
        let b = observation.boundingBox
        let left = Int(floor(b.minX * width)), top = Int(floor((1 - b.maxY) * height))
        let right = Int(ceil(b.maxX * width)), bottom = Int(ceil((1 - b.minY) * height))
        return Line(text: candidate.string, rect: [left, top, right - left, bottom - top], confidence: candidate.confidence)
    }
    return OCR(width: image.width, height: image.height, lines: lines)
}

// A page may need multiple viewport images, each captured at a reviewed scroll position.
struct Region: Decodable {
    let name: String
    let rect: [Int]
}
struct Frame: Decodable {
    let name: String
    let image: String
    let golden: String
    let form: [Int]
    let imageOnly: Bool?
    let textArea: [Int]?
    let expectedText: [String]?
    let icons: [Region]
    let maxFormDifference: Double
    let maxIconDifference: Double
}
struct Page: Decodable {
    let page: String
    let locale: String
    let reviewed: Bool
    let frames: [Frame]
}

func rect(_ spec: [Int], within bounds: CGRect) throws -> CGRect {
    guard spec.count == 4, spec[0] >= 0, spec[1] >= 0, spec[2] > 0, spec[3] > 0 else {
        throw InputError("Invalid region [x, y, width, height]: \(spec)")
    }
    let box = CGRect(x: spec[0], y: spec[1], width: spec[2], height: spec[3])
    guard bounds.contains(box) else { throw InputError("Region outside its parent: \(spec)") }
    return box
}

// Average neighbouring pixels before calculating a colour-weighted RGB distance.
// Luminance weights preserve sensitivity to shape/text while still measuring icon colour.
func thumbnail(_ image: CGImage, at box: CGRect) throws -> [UInt8] {
    guard let crop = image.cropping(to: box), let color = CGColorSpace(name: CGColorSpace.sRGB) else {
        throw InputError("Could not crop the comparison region")
    }
    let w = max(1, (crop.width + 1) / 2), h = max(1, (crop.height + 1) / 2)
    var data = [UInt8](repeating: 0, count: w * h * 4)
    try data.withUnsafeMutableBytes { bytes in
        let layout = CGBitmapInfo.byteOrder32Big.rawValue | CGImageAlphaInfo.noneSkipLast.rawValue
        guard let ctx = CGContext(data: bytes.baseAddress, width: w, height: h,
                                  bitsPerComponent: 8, bytesPerRow: w * 4, space: color, bitmapInfo: layout) else {
            throw InputError("Could not create comparison bitmap")
        }
        ctx.interpolationQuality = .medium
        ctx.draw(crop, in: CGRect(x: 0, y: 0, width: w, height: h))
    }
    return data
}

func difference(_ actual: CGImage, _ golden: CGImage, at box: CGRect) throws -> Double {
    let a = try thumbnail(actual, at: box), b = try thumbnail(golden, at: box)
    var total = 0.0
    for i in stride(from: 0, to: a.count, by: 4) {
        let r = Double(abs(Int(a[i]) - Int(b[i])))
        let g = Double(abs(Int(a[i + 1]) - Int(b[i + 1])))
        let blue = Double(abs(Int(a[i + 2]) - Int(b[i + 2])))
        total += 0.2126 * r + 0.7152 * g + 0.0722 * blue
    }
    return total / (Double(a.count / 4) * 255)
}

func words(_ text: String) -> String {
    // Match capture.py normalize(), including the Latin P in the Russian book title.
    text.replacingOccurrences(of: #"§."#, with: "", options: .regularExpression)
        .precomposedStringWithCompatibilityMapping
        .folding(options: .caseInsensitive, locale: Locale(identifier: "en_US_POSIX"))
        .replacingOccurrences(of: "ё", with: "е")
        .replacingOccurrences(of: #"\bр(?=[-‐‑–]книга)"#, with: "p", options: .regularExpression)
        .replacingOccurrences(of: #"[^\p{L}\p{N}]+"#, with: " ", options: .regularExpression)
        .trimmingCharacters(in: .whitespaces)
}

struct Comparison: Encodable {
    let name: String
    let difference: Double
    let limit: Double
}
struct FrameResult: Encodable {
    let name: String
    var ocr: OCR?
    var comparisons = [Comparison]()
    var failures = [String]()
    var incomplete = [String]()
}
struct Report: Encodable {
    let page: String
    let locale: String
    let status: String
    let incomplete: [String]
    let frames: [FrameResult]
}

func checkFrame(_ frame: Frame, page: Page, captures: URL, goldens: URL) -> FrameResult {
    var result = FrameResult(name: frame.name)
    do {
        guard !frame.name.isEmpty, !frame.image.isEmpty, !frame.golden.isEmpty,
              [frame.maxFormDifference, frame.maxIconDifference].allSatisfy({ (0..<1).contains($0) }),
              frame.icons.allSatisfy({ !$0.name.isEmpty && $0.name != "form" }),
              Set(frame.icons.map(\.name)).count == frame.icons.count else {
            throw InputError("Review frame names, expected text, icon names and thresholds")
        }
        let actualURL = captures.appendingPathComponent(frame.image)
        let goldenURL = goldens.appendingPathComponent(frame.golden)
        guard actualURL.standardizedFileURL.resolvingSymlinksInPath() != goldenURL.standardizedFileURL.resolvingSymlinksInPath() else {
            throw InputError("Capture and reviewed golden must be distinct files")
        }
        let image = try loadPNG(actualURL, label: "capture")
        let screen = CGRect(x: 0, y: 0, width: image.width, height: image.height)
        let form = try rect(frame.form, within: screen)
        let expectedText = frame.expectedText ?? []
        let textArea = try frame.textArea.map { try rect($0, within: form) }
        if frame.imageOnly == true {
            guard ["prank.placed", "vanilla.placed"].contains(page.page), expectedText.isEmpty, textArea == nil else {
                throw InputError("imageOnly is for placed chest pictures without text expectations")
            }
        } else if textArea == nil || expectedText.isEmpty || expectedText.contains(where: { words($0).isEmpty }) {
            throw InputError("Review the text area and expected visible words")
        }
        var regions = [("form", form, frame.maxFormDifference)]
        for icon in frame.icons {
            regions.append((icon.name, try rect(icon.rect, within: form), frame.maxIconDifference))
        }
        let ocr = try recognize(image, locale: page.locale)
        result.ocr = ocr
        let raw = ocr.lines.map(\.text).joined(separator: "\n")
        if raw.range(of: #"prankchest\s*(?:[.．]|item[.．])"#, options: [.caseInsensitive, .regularExpression]) != nil {
            result.failures.append("Visible raw localization key")
        }
        if let area = textArea {
            let body = ocr.lines.filter { area.contains(CGPoint(x: $0.box.midX, y: $0.box.midY)) }
            let tolerance = area.insetBy(dx: -1, dy: -1)
            for line in body where !tolerance.contains(line.box) {
                result.failures.append("Text crosses reviewed bounds: \(line.text)")
            }
            let visible = " " + words(body.map(\.text).joined(separator: " ")) + " "
            var start = visible.startIndex
            for expected in expectedText {
                if let match = visible.range(of: " " + words(expected) + " ", range: start..<visible.endIndex) {
                    start = visible.index(before: match.upperBound)
                } else {
                    result.failures.append("Expected visible text missing or out of order: \(expected)")
                }
            }
        }
        let golden = try loadPNG(goldenURL, label: "golden")
        guard image.width == golden.width, image.height == golden.height else {
            throw InputError("Golden and capture dimensions differ; verify the device profile")
        }
        for (name, box, limit) in regions {
            let score = try difference(image, golden, at: box)
            result.comparisons.append(Comparison(name: name, difference: score, limit: limit))
            if score > limit { result.failures.append("Golden mismatch: \(name)") }
        }
    } catch {
        result.incomplete.append(error.localizedDescription)
    }
    return result
}

func output<T: Encodable>(_ value: T) throws {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
    let data = try encoder.encode(value)
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data([10]))
}

let args = Array(CommandLine.arguments.dropFirst())
do {
    if (2...3).contains(args.count) && args[0] == "ocr" {
        try output(recognize(loadPNG(URL(fileURLWithPath: args[1])), locale: args.count == 3 ? args[2] : "en_US"))
    } else if args.count == 4 && args[0] == "check" {
        let data = try Data(contentsOf: URL(fileURLWithPath: args[1]))
        let page = try JSONDecoder().decode(Page.self, from: data)
        guard !page.page.isEmpty, ["ru_RU", "en_US", "en_GB"].contains(page.locale),
              !page.frames.isEmpty, Set(page.frames.map(\.name)).count == page.frames.count,
              Set(page.frames.map(\.image)).count == page.frames.count else {
            throw InputError("Expected a page identifier, supported locale and distinct viewport names and images")
        }
        let results = page.frames.map { checkFrame($0, page: page, captures: URL(fileURLWithPath: args[2]),
                                                 goldens: URL(fileURLWithPath: args[3])) }
        let incomplete = page.reviewed ? [] : ["Page coverage, regions, tolerances and goldens require owner review"]
        let failed = results.contains { !$0.failures.isEmpty }
        let partial = !incomplete.isEmpty || results.contains { !$0.incomplete.isEmpty }
        let status = failed ? "fail" : partial ? "incomplete" : "pass"
        try output(Report(page: page.page, locale: page.locale, status: status, incomplete: incomplete, frames: results))
        exit(failed ? 1 : partial ? 2 : 0)
    } else {
        throw InputError("Usage: vision ocr frame.png [locale] | vision check page.json captures-dir goldens-dir")
    }
} catch {
    try? output(["status": "incomplete", "error": String(describing: error)])
    exit(2)
}
