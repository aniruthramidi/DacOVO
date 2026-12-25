import SwiftUI
import WidgetKit

// Dacovo watch companion (watchOS).
//
// Setup: create a watchOS App target in Xcode, add this file, and share
// an App Group with the iPhone app. The phone writes the snapshot JSON
// (active / outToday / codDue / headline / subline / updatedAt) produced
// by src/lib/v14.ts watchSnapshot(). Until the target exists, the phone
// app saves the snapshot and shows it in More → Devices.

struct DacovoWatchSnapshot: Codable {
    var active: Int
    var outToday: Int
    var codDue: Int
    var headline: String
    var subline: String
    var updatedAt: String

    static let placeholder = DacovoWatchSnapshot(
        active: 0, outToday: 0, codDue: 0,
        headline: "Every parcel, tracked.",
        subline: "Open Dacovo on iPhone",
        updatedAt: "")
}

enum DacovoWatchStore {
    static let appGroup = "group.com.aniruthreddy.trackly"
    static let key = "dacovo.watchSnapshot"

    static func load() -> DacovoWatchSnapshot {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let data = defaults.data(forKey: key),
              let snapshot = try? JSONDecoder().decode(
                DacovoWatchSnapshot.self, from: data)
        else { return .placeholder }
        return snapshot
    }
}

struct DacovoWatchView: View {
    @State private var snapshot = DacovoWatchStore.load()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("◆ Dacovo")
                    .font(.headline)
                    .foregroundColor(Color(red: 0, green: 0.9, blue: 1))
                Text(snapshot.headline)
                    .font(.subheadline).fontWeight(.semibold)
                Text(snapshot.subline)
                    .font(.caption).foregroundColor(.gray)
                HStack {
                    stat("\(snapshot.active)", "active")
                    stat("\(snapshot.outToday)", "out today")
                    stat("\(snapshot.codDue)", "COD")
                }
                Button("Refresh") { snapshot = DacovoWatchStore.load() }
            }
            .padding()
        }
        .onAppear { snapshot = DacovoWatchStore.load() }
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack {
            Text(value).font(.title3).fontWeight(.bold)
            Text(label).font(.caption2).foregroundColor(.gray)
        }
        .frame(maxWidth: .infinity)
    }
}

@main
struct DacovoWatchApp: App {
    var body: some Scene {
        WindowGroup { DacovoWatchView() }
    }
}
