// How long the add-on's own ticks take: loaded before main.js, so that every interval it starts is timed.
import { System } from "@minecraft/server";

/** Milliseconds spent in intervals, and how many times one has run. Single ticks are too short for Date.now(): look at many. */
export const clock = { spent: 0, runs: 0 };

const runInterval = System.prototype.runInterval;
System.prototype.runInterval = function (callback, ticks) {
    return runInterval.call(this, () => {
        const t = Date.now();
        try {
            callback();
        } finally {
            clock.spent += Date.now() - t;
            clock.runs++;
        }
    }, ticks);
};
