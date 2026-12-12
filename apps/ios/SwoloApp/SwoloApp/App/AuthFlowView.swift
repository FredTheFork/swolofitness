import AuthenticationServices
import CryptoKit
import SwiftUI
import SwoloSession
import SwoloUI

private enum AppleSignInError: LocalizedError {
    case missingToken

    var errorDescription: String? {
        "Apple did not return a sign-in token. Try again."
    }
}

private enum AppleNonce {
    static func random() -> String {
        UUID().uuidString.replacingOccurrences(of: "-", with: "")
    }

    static func sha256(_ input: String) -> String {
        SHA256.hash(data: Data(input.utf8))
            .map { String(format: "%02x", $0) }
            .joined()
    }
}

@MainActor
struct AuthFlowView: View {
    enum Mode {
        case welcome
        case login
        case register
        case forgot
        case reset
    }

    @ObservedObject var model: SessionModel
    @State private var mode: Mode = .welcome
    @State private var email = ""
    @State private var password = ""
    @State private var confirmation = ""
    @State private var dateOfBirth = Calendar.current.date(
        byAdding: .year,
        value: -18,
        to: Date()
    ) ?? Date()
    @State private var acceptedTerms = false
    @State private var resetToken = ""
    @State private var showLegalDocs = false

    /// The 18+ gate is enforced by the API. The picker stops at the same date
    /// so a minor cannot fill the form and wait for a refusal.
    private var latestBirthDate: Date {
        Calendar.current.date(byAdding: .year, value: -18, to: Date()) ?? Date()
    }
    @State private var busy = false
    @State private var errorMessage: String?
    @State private var notice: String?
    @State private var appleNonce: String?

    /// Native Apple sign-in is shown only when the build declares that the
    /// Sign in with Apple capability is enabled. A hidden button is better
    /// than a visible one that cannot complete.
    private var appleSignInEnabled: Bool {
        (Bundle.main.object(forInfoDictionaryKey: "SwoloAppleSignInEnabled") as? String) == "YES"
    }

    private var dateFormatter: DateFormatter {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }

    var body: some View {
        GeometryReader { proxy in
            ZStack {
                hero
                ScrollView(.vertical, showsIndicators: false) {
                    VStack(alignment: .leading, spacing: 14) {
                        topBar
                        if mode == .welcome {
                            Spacer(minLength: 26)
                            headline
                            Spacer(minLength: 40)
                            welcomeActions
                            Text("You must be 18 or older. Your date of birth is never shown.")
                                .font(SwoloType.caption)
                                .foregroundStyle(SwoloPalette.textTertiary)
                        } else {
                            Spacer(minLength: 26)
                            panel
                        }
                        statusMessages
                    }
                    .padding(.horizontal, 22)
                    .padding(.top, 12)
                    .padding(.bottom, 28)
                    .frame(maxWidth: 560)
                    .frame(minHeight: proxy.size.height - 40, alignment: .top)
                    .frame(maxWidth: .infinity)
                }
                .scrollDismissesKeyboard(.interactively)
            }
        }
        .onChange(of: model.pendingResetToken) { _, token in
            guard let token else { return }
            resetToken = token
            mode = .reset
            notice = "Choose a new password for your account."
            model.pendingResetToken = nil
        }
        .onChange(of: mode) { _, _ in
            errorMessage = nil
            notice = nil
        }
        .accessibilityIdentifier("app.root")
    }

    // MARK: - Reference hero

    /// The photograph is readable through the middle of the screen and resolves
    /// into the canvas behind the headline and the actions.
    private var hero: some View {
        GeometryReader { proxy in
            Image("SwoloHero")
                .resizable()
                .scaledToFill()
                .frame(width: proxy.size.width, height: proxy.size.height)
                .clipped()
                .overlay(
                    LinearGradient(
                        stops: [
                            .init(color: SwoloPalette.ink.opacity(0.92), location: 0),
                            .init(color: SwoloPalette.ink.opacity(0.64), location: 0.26),
                            .init(color: SwoloPalette.ink.opacity(0.38), location: 0.48),
                            .init(color: SwoloPalette.ink.opacity(0.78), location: 0.72),
                            .init(color: SwoloPalette.ink, location: 0.90)
                        ],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                )
                .overlay(
                    LinearGradient(
                        colors: [SwoloPalette.ink.opacity(0.45), .clear],
                        startPoint: .leading,
                        endPoint: .trailing
                    )
                )
        }
        .ignoresSafeArea()
    }

    private var topBar: some View {
        HStack(alignment: .center) {
            Text("SWOLO")
                .swoloDisplay(22)
                .tracking(2.4)
                .foregroundStyle(SwoloPalette.textPrimary)
                .accessibilityIdentifier("app.title")
            Spacer()
            if mode == .welcome {
                Text("18+")
                    .font(SwoloType.meta)
                    .tracking(1)
                    .foregroundStyle(SwoloPalette.textSecondary)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .overlay(
                        RoundedRectangle(cornerRadius: SwoloRadius.chip, style: .continuous)
                            .stroke(SwoloPalette.hairlineStrong, lineWidth: 1)
                    )
            } else {
                SwoloIconButton("xmark", label: "Close") {
                    mode = .welcome
                }
            }
        }
        .padding(.top, 4)
    }

    private var headline: some View {
        VStack(alignment: .leading, spacing: 14) {
            (
                Text("Train together.\n")
                    .foregroundColor(SwoloPalette.textPrimary.opacity(0.55))
                    + Text("Find your people.")
                    .foregroundColor(SwoloPalette.textPrimary)
            )
            .swoloDisplay(44)
            .lineSpacing(2)
            .fixedSize(horizontal: false, vertical: true)
            Text(
                "A private, 18+ community for people who train. Your profile is yours: " +
                    "choose what is public and what stays between connections."
            )
            .font(SwoloType.body)
            .foregroundStyle(SwoloPalette.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private var statusMessages: some View {
        if busy {
            ProgressView()
                .tint(SwoloPalette.accent)
                .frame(maxWidth: .infinity)
                .padding(.top, 4)
        }
        if let errorMessage {
            SwoloNotice(errorMessage, isError: true)
        }
        if let notice {
            SwoloNotice(notice)
        }
    }

    // MARK: - Forms

    @ViewBuilder
    private var panel: some View {
        switch mode {
        case .welcome:
            // Unreachable: `body` renders the welcome composition directly.
            EmptyView()
        case .login:
            formCard { login }
        case .register:
            formCard { register }
        case .forgot:
            formCard { forgot }
        case .reset:
            formCard { reset }
        }
    }

    private func formCard<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            content()
        }
        .padding(SwoloMetrics.cardPadding)
        .background(
            SwoloPalette.inkElevated,
            in: RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
        )
        .overlay(
            RoundedRectangle(cornerRadius: SwoloRadius.card, style: .continuous)
                .stroke(SwoloPalette.hairline, lineWidth: 1)
        )
    }

    private var welcomeActions: some View {
        VStack(spacing: 10) {
            SwoloPrimaryButton("Create an account", systemImage: "arrow.right") {
                mode = .register
            }
            SwoloSecondaryButton("Sign in") {
                mode = .login
            }
            if appleSignInEnabled {
                SignInWithAppleButton(.continue) { request in
                    let nonce = AppleNonce.random()
                    appleNonce = nonce
                    request.requestedScopes = [.fullName, .email]
                    request.nonce = AppleNonce.sha256(nonce)
                } onCompletion: { result in
                    Task { await completeAppleSignIn(result) }
                }
                .signInWithAppleButtonStyle(.white)
                .frame(height: SwoloMetrics.controlHeight)
                .clipShape(RoundedRectangle(cornerRadius: SwoloRadius.control, style: .continuous))
                .disabled(busy)
            }
        }
    }

    private var formTitle: some View {
        Text(
            mode == .login
                ? "Welcome back"
                : mode == .register
                    ? "Create your account"
                    : mode == .forgot
                        ? "Reset your password"
                        : "Choose a new password"
        )
        .swoloDisplay(28)
        .foregroundStyle(SwoloPalette.textPrimary)
        .fixedSize(horizontal: false, vertical: true)
    }

    private var login: some View {
        VStack(alignment: .leading, spacing: 12) {
            formTitle
            TextField("Email", text: $email)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(SwoloFieldStyle())
            SecureField("Password", text: $password)
                .textContentType(.password)
                .textFieldStyle(SwoloFieldStyle())
            SwoloPrimaryButton("Sign in", busy: busy) {
                Task { await signIn() }
            }
            .disabled(!canSignIn)
            HStack(spacing: 8) {
                SwoloChip("Forgot password?") {
                    mode = .forgot
                }
                .disabled(email.isEmpty)
                SwoloChip("Resend verification") {
                    Task { await resendVerification() }
                }
                .disabled(email.isEmpty)
            }
            Button("Back") { mode = .welcome }
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
        }
    }

    private var register: some View {
        VStack(alignment: .leading, spacing: 12) {
            formTitle
            TextField("Email", text: $email)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(SwoloFieldStyle())
            SecureField("Password (at least 12 characters)", text: $password)
                .textContentType(.newPassword)
                .textFieldStyle(SwoloFieldStyle())
            DatePicker(
                "Date of birth",
                selection: $dateOfBirth,
                in: ...latestBirthDate,
                displayedComponents: .date
            )
            .datePickerStyle(.compact)
            .tint(SwoloPalette.accent)
            .foregroundStyle(SwoloPalette.textPrimary)
            Text("You must be 18 or older. Your date of birth is never shown.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textTertiary)
            Toggle("I agree to the Terms and Privacy Policy.", isOn: $acceptedTerms)
                .font(SwoloType.callout)
                .tint(SwoloPalette.accent)
            HStack(spacing: 14) {
                Button("Terms") { showLegalDocs = true }
                Button("Privacy") { showLegalDocs = true }
                Button("Guidelines") { showLegalDocs = true }
                Spacer(minLength: 0)
            }
            .font(SwoloType.caption)
            .tint(SwoloPalette.accent)
            .sheet(isPresented: $showLegalDocs) {
                LegalView()
            }
            SwoloPrimaryButton("Create account", busy: busy) {
                Task { await registerAccount() }
            }
            .disabled(!canRegister)
            Button("I already have an account") {
                mode = .login
            }
            .font(SwoloType.caption)
            .foregroundStyle(SwoloPalette.textSecondary)
        }
    }

    private var forgot: some View {
        VStack(alignment: .leading, spacing: 12) {
            formTitle
            Text("Enter your email and we will send a reset link if an account exists.")
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
            TextField("Email", text: $email)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(SwoloFieldStyle())
            SwoloPrimaryButton("Send reset link", busy: busy) {
                Task { await sendReset() }
            }
            .disabled(email.isEmpty)
            Button("Back to sign in") { mode = .login }
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
        }
    }

    private var reset: some View {
        VStack(alignment: .leading, spacing: 12) {
            formTitle
            TextField("Reset token", text: $resetToken)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(SwoloFieldStyle())
            SecureField("New password", text: $password)
                .textContentType(.newPassword)
                .textFieldStyle(SwoloFieldStyle())
            SecureField("Confirm new password", text: $confirmation)
                .textContentType(.newPassword)
                .textFieldStyle(SwoloFieldStyle())
            SwoloPrimaryButton("Update password", busy: busy) {
                Task { await resetPassword() }
            }
            .disabled(!canReset)
            Button("Back to sign in") { mode = .login }
                .font(SwoloType.caption)
                .foregroundStyle(SwoloPalette.textSecondary)
        }
    }

    private var canSignIn: Bool {
        !busy && email.contains("@") && !password.isEmpty
    }

    private var canRegister: Bool {
        !busy && email.contains("@") && password.count >= 12 && acceptedTerms
    }

    private var canReset: Bool {
        !busy && !resetToken.isEmpty && password.count >= 12 && password == confirmation
    }

    private func completeAppleSignIn(_ result: Result<ASAuthorization, Error>) async {
        busy = true
        errorMessage = nil
        do {
            let authorization = try result.get()
            guard
                let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                let tokenData = credential.identityToken,
                let identityToken = String(data: tokenData, encoding: .utf8),
                let nonce = appleNonce
            else {
                throw AppleSignInError.missingToken
            }
            try await model.manager.socialSignIn(
                provider: .apple,
                request: SocialAuthRequest(
                    identityToken: identityToken,
                    nonce: nonce,
                    dateOfBirth: dateFormatter.string(from: dateOfBirth),
                    acceptedTermsVersion: "2026-01",
                    acceptedPrivacyVersion: "2026-01",
                    device: model.device
                )
            )
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    private func signIn() async {
        busy = true
        errorMessage = nil
        do {
            try await model.manager.login(
                email: email.trimmingCharacters(in: .whitespacesAndNewlines),
                password: password,
                device: model.device
            )
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    private func registerAccount() async {
        busy = true
        errorMessage = nil
        do {
            let request = RegisterRequest(
                email: email.trimmingCharacters(in: .whitespacesAndNewlines),
                password: password,
                dateOfBirth: dateFormatter.string(from: dateOfBirth),
                locale: Locale.current.swoloIdentifier,
                timezone: TimeZone.current.identifier,
                acceptedTermsVersion: "2026-01",
                acceptedPrivacyVersion: "2026-01",
                device: model.device
            )
            try await model.manager.register(request)
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    private func sendReset() async {
        busy = true
        errorMessage = nil
        do {
            try await model.manager.forgotPassword(
                email: email.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            notice = "If an account exists for that address, a reset link is on its way."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    private func resetPassword() async {
        busy = true
        errorMessage = nil
        do {
            try await model.manager.resetPassword(token: resetToken, newPassword: password)
            notice = "Password updated. Sign in with your new password."
            mode = .login
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }

    private func resendVerification() async {
        busy = true
        errorMessage = nil
        do {
            try await model.manager.resendVerification(
                email: email.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            notice = "If the address needs verification, a new link is on its way."
        } catch {
            errorMessage = error.localizedDescription
        }
        busy = false
    }
}
