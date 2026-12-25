import WidgetKit
import SwiftUI
import ActivityKit

// Dacovo iOS home-screen widget + Live Activity.
// Add this file to a Widget Extension target in Xcode (File > New >
// Target > Widget Extension, include Live Activity), with an App Group
// shared with the main app so the snapshot written by the app
// (widgetSnapshot: active / outToday / codDue / next) can be read here.
// Until that target is added in Xcode, the in-app Tools > Widget
// preview shows exactly what the widget will display.

struct DacovoEntry: TimelineEntry {
    let date: Date
    let headline: String
    let subline: String
}

struct DacovoProvider: TimelineProvider {
    func placeholder(in context: Context) -> DacovoEntry {
        DacovoEntry(date: Date(), headline: "Every parcel, tracked.",
                    subline: "Open Dacovo")
    }
    func getSnapshot(in context: Context,
                     completion: @escaping (DacovoEntry) -> Void) {
        completion(placeholder(in: context))
    }
    func getTimeline(in context: Context,
                     completion: @escaping (Timeline<DacovoEntry>) -> Void) {
        let entry = placeholder(in: context)
        completion(Timeline(entries: [entry],
                            policy: .after(Date().addingTimeInterval(3600))))
    }
}

struct DacovoWidgetView: View {
    var entry: DacovoEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("◆ Dacovo").font(.headline)
                .foregroundColor(Color(red: 0, green: 0.9, blue: 1))
            Text(entry.headline).font(.subheadline).foregroundColor(.white)
            Text(entry.subline).font(.caption).foregroundColor(.gray)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding()
        .background(Color.black)
    }
}

struct DacovoWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DacovoWidget", provider: DacovoProvider()) {
            DacovoWidgetView(entry: $0)
        }
        .configurationDisplayName("Dacovo parcels")
        .description("Next parcel, out-today count and COD due.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

// Live Activity: out-for-delivery parcel on Lock Screen / Dynamic Island.
struct DacovoActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var status: String
        var eta: String
        var city: String
    }
    var item: String
    var courier: String
}

// Lock Screen + Dynamic Island presentation for the Live Activity
// started by DacovoLiveActivity.swift in the main app target.
struct DacovoLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: DacovoActivityAttributes.self) { context in
            HStack(spacing: 12) {
                Text("◆").foregroundColor(
                    Color(red: 0, green: 0.9, blue: 1))
                VStack(alignment: .leading, spacing: 2) {
                    Text(context.attributes.item)
                        .font(.headline).lineLimit(1)
                    Text("\(context.state.status)"
                         + (context.state.city.isEmpty
                            ? "" : " · \(context.state.city)"))
                        .font(.caption).foregroundColor(.gray)
                }
                Spacer()
                Text(context.state.eta).font(.caption).fontWeight(.bold)
            }
            .padding()
            .activityBackgroundTint(Color.black)
            .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text("◆ Dacovo").foregroundColor(
                        Color(red: 0, green: 0.9, blue: 1))
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(context.state.eta).font(.caption)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text("\(context.attributes.item) · "
                         + "\(context.state.status)")
                        .font(.caption).lineLimit(2)
                }
            } compactLeading: {
                Text("◆").foregroundColor(
                    Color(red: 0, green: 0.9, blue: 1))
            } compactTrailing: {
                Text(context.state.eta).font(.caption2)
            } minimal: {
                Text("◆").foregroundColor(
                    Color(red: 0, green: 0.9, blue: 1))
            }
        }
    }
}

@main
struct DacovoWidgetBundle: WidgetBundle {
    var body: some Widget {
        DacovoWidget()
        DacovoLiveActivityWidget()
    }
}
