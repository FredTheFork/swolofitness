import SwiftUI
import SwoloSession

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

    /// The 18+ gate is enforced by the API. The picker stops at the same date
    /// so a minor cannot fill the form and wait for a refusal.
    private var latestBirthDate: Date {
        Calendar.current.date(byAdding: .year, value: -18, to: Date()) ?? Date()
    }
    @State private var busy = false
    @State private var errorMessage: String?
    @State private var notice: String?

    private var dateFormatter: DateFormatter {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("SWOLO")
                    .font(.largeTitle.bold())
                    .accessibilityIdentifier("app.title")
                Text("Train together. Find your people.")
                    .foregroundStyle(.secondary)

                switch mode {
                case .welcome:
                    welcome
                case .login:
                    login
                case .register:
                    register
                case .forgot:
                    forgot
                case .reset:
                    reset
                }

                if busy {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                }
                if let errorMessage {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                        .font(.footnote)
                }
                if let notice {
                    Text(notice)
                        .foregroundStyle(.tint)
                        .font(.footnote)
                }
            }
            .padding(24)
            .frame(maxWidth: 520)
            .frame(maxWidth: .infinity)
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

    private var welcome: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(
                "A private, 18+ community for people who train. Your profile is yours: " +
                    "choose what is public and what stays between connections."
            )
            .font(.body)
            Button("Create an account") {
                mode = .register
            }
            .buttonStyle(.borderedProminent)
            .frame(maxWidth: .infinity)
            Button("Sign in") {
                mode = .login
            }
            .buttonStyle(.bordered)
            .frame(maxWidth: .infinity)
        }
    }

    private var login: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Welcome back").font(.title2.bold())
            TextField("Email", text: $email)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(.roundedBorder)
            SecureField("Password", text: $password)
                .textContentType(.password)
                .textFieldStyle(.roundedBorder)
            Button("Sign in") {
                Task { await signIn() }
            }
            .buttonStyle(.borderedProminent)
            .disabled(!canSignIn)
            HStack {
                Button("Forgot password?") {
                    mode = .forgot
                }
                .disabled(email.isEmpty)
                Button("Resend verification") {
                    Task { await resendVerification() }
                }
                .disabled(email.isEmpty)
            }
            .font(.footnote)
            Button("Back") { mode = .welcome }
                .font(.footnote)
        }
    }

    private var register: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Create your account").font(.title2.bold())
            TextField("Email", text: $email)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(.roundedBorder)
            SecureField("Password (at least 12 characters)", text: $password)
                .textContentType(.newPassword)
                .textFieldStyle(.roundedBorder)
            DatePicker(
                "Date of birth",
                selection: $dateOfBirth,
                in: ...latestBirthDate,
                displayedComponents: .date
            )
            .datePickerStyle(.compact)
            Text("You must be 18 or older. Your date of birth is never shown.")
                .font(.caption)
                .foregroundStyle(.secondary)
            Toggle("I agree to the Terms and Privacy Policy.", isOn: $acceptedTerms)
            Button("Create account") {
                Task { await registerAccount() }
            }
            .buttonStyle(.borderedProminent)
            .disabled(!canRegister)
            Button("I already have an account") {
                mode = .login
            }
            .font(.footnote)
        }
    }

    private var forgot: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Reset your password").font(.title2.bold())
            Text("Enter your email and we will send a reset link if an account exists.")
                .font(.footnote)
            TextField("Email", text: $email)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(.roundedBorder)
            Button("Send reset link") {
                Task { await sendReset() }
            }
            .buttonStyle(.borderedProminent)
            .disabled(email.isEmpty)
            Button("Back to sign in") { mode = .login }
                .font(.footnote)
        }
    }

    private var reset: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Choose a new password").font(.title2.bold())
            TextField("Reset token", text: $resetToken)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(.roundedBorder)
            SecureField("New password", text: $password)
                .textContentType(.newPassword)
                .textFieldStyle(.roundedBorder)
            SecureField("Confirm new password", text: $confirmation)
                .textContentType(.newPassword)
                .textFieldStyle(.roundedBorder)
            Button("Update password") {
                Task { await resetPassword() }
            }
            .buttonStyle(.borderedProminent)
            .disabled(!canReset)
            Button("Back to sign in") { mode = .login }
                .font(.footnote)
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
