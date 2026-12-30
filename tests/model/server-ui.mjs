// A stand-in for @minecraft/server-ui: every window is closed at once.
export class ActionFormData { title() { return this; } body() { return this; } button() { return this; } async show() { return { canceled: true }; } }
export class ModalFormData { title() { return this; } textField() { return this; } async show() { return { canceled: true }; } }
export class MessageFormData { title() { return this; } body() { return this; } button1() { return this; } button2() { return this; } async show() { return { canceled: true }; } }
export const FormCancelationReason = { UserBusy: "UserBusy", UserClosed: "UserClosed" };
