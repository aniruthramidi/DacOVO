import AppIntents
import Foundation
import UIKit

// Siri / Shortcuts intents for Dacovo. Copied into the iOS app target
// by plugins/withShortcuts.js on `expo prebuild`.
// Each intent opens the same deep link the PWA/Android shortcuts use:
//   trackly://shortcut?action=add | cod | more | gmail

private func openDacovo(_ action: String) async {
    guard let url = URL(string: "trackly://shortcut?action=\(action)")
    else { return }
    await MainActor.run { UIApplication.shared.open(url) }
}

struct AddParcelIntent: AppIntent {
    static var title: LocalizedStringResource = "Add a parcel in Dacovo"
    static var description = IntentDescription(
        "Open Dacovo to add or scan a parcel tracking ID.")
    static var openAppWhenRun: Bool = true

    func perform() async throws -> some IntentResult {
        await openDacovo("add")
        return .result()
    }
}

struct CodDueIntent: AppIntent {
    static var title: LocalizedStringResource = "Check COD due in Dacovo"
    static var description = IntentDescription(
        "Open Dacovo delivery tools to see cash-on-delivery due.")
    static var openAppWhenRun: Bool = true

    func perform() async throws -> some IntentResult {
        await openDacovo("cod")
        return .result()
    }
}

struct DacovoShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AddParcelIntent(),
                    phrases: ["Add a parcel in \(.applicationName)",
                              "Track a parcel with \(.applicationName)"],
                    shortTitle: "Add parcel",
                    systemImageName: "cube.box")
        AppShortcut(intent: CodDueIntent(),
                    phrases: ["Check COD due in \(.applicationName)"],
                    shortTitle: "COD due",
                    systemImageName: "banknote")
    }
}
