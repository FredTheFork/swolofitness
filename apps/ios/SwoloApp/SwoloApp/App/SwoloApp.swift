import SwiftUI
import UIKit
import UserNotifications
import SwoloUI

/// Application entry point and composition root.
///
/// Product features are added in their owning phases. Phase 2 deliberately
/// ships only the configuration gate and an empty root, so no screen can be
/// mistaken for working functionality.
extension Notification.Name {
    static let swoloPushToken = Notification.Name("swolo.push.token")
    static let swoloOpenLink = Notification.Name("swolo.open.link")
}

final class AppDelegate: NSObject, UIApplicationDelegate, @preconcurrency UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    static func requestAuthorizationAndRegister() async {
        #if targetEnvironment(simulator)
        // Simulator builds cannot receive remote push tokens. Skip the system
        // notification prompt so simulator previews stay deterministic; the
        // hosted Maestro runs cannot reliably dismiss that system alert.
        // Physical devices keep the normal authorization prompt.
        return
        #else
        let centre = UNUserNotificationCenter.current()
        let granted = (try? await centre.requestAuthorization(options: [.alert, .badge, .sound])) ?? false
        guard granted else { return }
        await MainActor.run {
            UIApplication.shared.registerForRemoteNotifications()
        }
        #endif
    }

    func application(
        _ application: UIApplication,
        didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        NotificationCenter.default.post(name: .swoloPushToken, object: token)
    }

    func application(
        _ application: UIApplication,
        didFailToRegisterForRemoteNotificationsWithError error: Error
    ) {
        // Devices without an APNs entitlement or network still use the in-app inbox.
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .sound, .badge]
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        let info = response.notification.request.content.userInfo
        let link = (info["deep_link"] as? String)
            ?? ((info["data"] as? [String: Any])?["deep_link"] as? String)
        if let link {
            NotificationCenter.default.post(name: .swoloOpenLink, object: link)
        }
    }
}

@main
struct SwoloApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    private let configuration: Result<AppConfiguration, AppConfiguration.ConfigurationError>

    init() {
        do {
            configuration = .success(try AppConfiguration.load())
        } catch let error as AppConfiguration.ConfigurationError {
            configuration = .failure(error)
        } catch {
            configuration = .failure(.unexpected)
        }
        // The redesigned shell draws its own floating bar, so the system tab bar
        // must not render underneath it. Set before the first TabView exists.
        UITabBar.appearance().isHidden = true
    }

    var body: some Scene {
        WindowGroup {
            AppRootView(configuration: configuration)
                .preferredColorScheme(.dark)
                .tint(SwoloPalette.accent)
        }
    }
}
