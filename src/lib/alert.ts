import { Alert as NativeAlert, Platform } from "react-native";

export interface AlertButton {
  text?: string;
  style?: "default" | "cancel" | "destructive";
  onPress?: () => void | Promise<void>;
}

/** Alert that also works on web/PWA: react-native-web's Alert drops
 * buttons, which would break delete/clear confirmations. On web we
 * map 1 button -> window.alert, 2+ -> window.confirm (first
 * non-cancel button), and multi-choice menus to a numbered prompt. */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]): void {
    if (Platform.OS !== "web" || typeof window === "undefined"
        || typeof window.alert !== "function") {
      NativeAlert.alert(title, message, buttons as never);
      return;
    }
    const text = message ? `${title}\n\n${message}` : title;
    const list = buttons?.length ? buttons : [{ text: "OK" }];
    if (list.length === 1) {
      window.alert(text);
      void list[0].onPress?.();
      return;
    }
    const choices = list.filter((b) => b.style !== "cancel");
    if (choices.length === 1) {
      if (window.confirm(text)) void choices[0].onPress?.();
      else void list.find((b) => b.style === "cancel")?.onPress?.();
      return;
    }
    const menu = choices.map((b, i) => `${i + 1}. ${b.text ?? "OK"}`).join("\n");
    const picked = window.prompt(`${text}\n\n${menu}\n\nType a number:`);
    const idx = picked ? Number.parseInt(picked, 10) - 1 : -1;
    if (idx >= 0 && idx < choices.length) void choices[idx].onPress?.();
  },
};
