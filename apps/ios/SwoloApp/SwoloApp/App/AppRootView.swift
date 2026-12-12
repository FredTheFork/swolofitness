import Foundation
import SwiftUI
import SwoloCore
import SwoloSession

/// The app root. Configuration failures stay visible; a configured build starts
/// the session restore gate before any product surface is shown.
@MainActor
struct AppRootView: View {
    let configuration: Result<AppConfiguration, AppConfiguration.ConfigurationError>

    var body: some View {
        switch configuration {
        case .success(let configuration):
            SessionGate(configuration: configuration)
        case .failure:
            VStack(spacing: 12) {
                Text(String(localized: "SWOLO"))
                    .font(.largeTitle.bold())
                    .accessibilityIdentifier("app.title")
                Text(String(localized: "This build is not configured correctly."))
                    .font(.body)
                    .multilineTextAlignment(.center)
                    .accessibilityIdentifier("app.configuration-error")
            }
            .padding()
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .accessibilityIdentifier("app.root")
        }
    }
}

@MainActor
private struct SessionGate: View {
    @StateObject private var model: SessionModel
    private let configuration: AppConfiguration

    init(configuration: AppConfiguration) {
        self.configuration = configuration
        _model = StateObject(wrappedValue: SessionModel(configuration: configuration))
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
            ?? "0.1.0"
        LegalDirectory.shared.configure(
            baseURL: configuration.apiBaseURL,
            clientVersion: version
        )
    }

    var body: some View {
        Group {
            switch model.state {
            case .launching:
                VStack(spacing: 12) {
                    Text(String(localized: "SWOLO"))
                        .font(.largeTitle.bold())
                        .accessibilityIdentifier("app.title")
                    ProgressView()
                }
            case .unauthenticated:
                AuthFlowView(model: model)
                    .accessibilityIdentifier("session.unauthenticated")
            case .authenticated(let userID):
                SignedInView(session: model, userID: userID, configuration: configuration)
                    .id(userID)
                    .accessibilityIdentifier("session.authenticated")
            }

            if let error = model.errorMessage, model.state == .unauthenticated {
                Text(error)
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityIdentifier("app.root")
        .onOpenURL { model.handle($0) }
    }
}
