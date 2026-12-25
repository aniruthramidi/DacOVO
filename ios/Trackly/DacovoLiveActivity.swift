import ActivityKit
import Foundation
import React

// Dacovo Live Activity manager + React Native bridge.
//
// Setup (one-time, in Xcode):
// 1. Add this file and DacovoLiveActivityBridge.m to the main app target.
// 2. Add ios/TracklyWidget/DacovoWidget.swift to a Widget Extension
//    target with Live Activity enabled and the same App Group.
// 3. Info.plist: NSSupportsLiveActivities = true.
// Until then the JS layer saves the payload and honestly tells the user
// the native target is not in the build yet.

@objc(DacovoLiveActivity)
final class DacovoLiveActivity: NSObject {
    @objc static func requiresMainQueueSetup() -> Bool { false }

    @objc(startOrUpdate:resolver:rejecter:)
    func startOrUpdate(_ payload: NSDictionary,
                       resolver resolve: @escaping RCTPromiseResolveBlock,
                       rejecter reject: @escaping RCTPromiseRejectBlock) {
        guard #available(iOS 16.2, *) else {
            reject("unsupported", "Live Activities need iOS 16.2+.", nil)
            return
        }
        let trackingId = payload["trackingId"] as? String ?? ""
        let attributes = DacovoActivityAttributes(
            item: payload["item"] as? String ?? "Parcel",
            courier: payload["courier"] as? String ?? "Dacovo")
        let state = DacovoActivityAttributes.ContentState(
            status: payload["status"] as? String ?? "In transit",
            eta: payload["eta"] as? String ?? "",
            city: payload["city"] as? String ?? "")
        Task {
            if let existing = Activity<DacovoActivityAttributes>.activities
                .first(where: { $0.attributes.item == attributes.item
                    && $0.attributes.courier == attributes.courier }) {
                await existing.update(ActivityContent(state: state,
                                                      staleDate: nil))
                resolve(["updated": true, "trackingId": trackingId])
                return
            }
            do {
                _ = try Activity.request(
                    attributes: attributes,
                    content: ActivityContent(state: state, staleDate: nil),
                    pushType: nil)
                resolve(["started": true, "trackingId": trackingId])
            } catch {
                reject("live_activity_failed",
                       "Could not start Live Activity.", error)
            }
        }
    }

    @objc(end:resolver:rejecter:)
    func end(_ trackingId: String,
             resolver resolve: @escaping RCTPromiseResolveBlock,
             rejecter reject: @escaping RCTPromiseRejectBlock) {
        guard #available(iOS 16.2, *) else { resolve(["ended": false]); return }
        Task {
            for activity in Activity<DacovoActivityAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            resolve(["ended": true, "trackingId": trackingId])
        }
    }
}
