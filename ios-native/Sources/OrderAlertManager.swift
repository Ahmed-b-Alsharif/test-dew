import Foundation
import UserNotifications

@MainActor
final class OrderAlertManager: NSObject, UNUserNotificationCenterDelegate {
    static let shared = OrderAlertManager()

    private let center = UNUserNotificationCenter.current()

    private override init() {
        super.init()
        center.delegate = self
    }

    func requestPermission() async -> Bool {
        do {
            return try await center.requestAuthorization(options: [.alert, .sound, .badge])
        } catch {
            return false
        }
    }

    func sendNewOrder(number: String, customer: String, total: String) {
        let content = UNMutableNotificationContent()
        content.title = "New DEW order"
        let details = [customer, total].filter { !$0.isEmpty }.joined(separator: " · ")
        content.body = details.isEmpty ? "Order \(number) has arrived." : "Order \(number) · \(details)"
        content.sound = .default
        content.threadIdentifier = "dew-new-orders"

        let request = UNNotificationRequest(
            identifier: "dew-order-\(number)-\(UUID().uuidString)",
            content: content,
            trigger: nil
        )
        center.add(request)
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .sound, .list])
    }
}
