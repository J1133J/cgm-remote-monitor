import SwiftUI

struct SettingsView: View {
    @AppStorage("claude_api_key") private var apiKey: String = ""
    @AppStorage("use_vision_for_parsing") private var useVisionForParsing: Bool = true
    @Environment(\.dismiss) private var dismiss
    @State private var isKeyVisible = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        Label("Claude API Key", systemImage: "key.fill")
                            .font(.headline)

                        HStack {
                            Group {
                                if isKeyVisible {
                                    TextField("sk-ant-...", text: $apiKey)
                                } else {
                                    SecureField("sk-ant-...", text: $apiKey)
                                }
                            }
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .font(.system(.body, design: .monospaced))

                            Button(action: { isKeyVisible.toggle() }) {
                                Image(systemName: isKeyVisible ? "eye.slash" : "eye")
                                    .foregroundStyle(.secondary)
                            }
                        }

                        Text("Get your API key from console.anthropic.com")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 4)
                } header: {
                    Text("Authentication")
                }

                Section {
                    Toggle(isOn: $useVisionForParsing) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Send Image to Claude")
                            Text("Sends photo directly to Claude for parsing instead of OCR first. More accurate but uses more API tokens.")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .tint(.orange)
                } header: {
                    Text("Parsing Mode")
                } footer: {
                    Text("When disabled, text is extracted on-device via OCR then sent to Claude.")
                }

                Section {
                    HStack {
                        Image(systemName: "1.circle.fill")
                            .foregroundStyle(.orange)
                        Text("Take a photo of your grocery list")
                    }
                    HStack {
                        Image(systemName: "2.circle.fill")
                            .foregroundStyle(.orange)
                        Text("Claude AI extracts and organizes the items")
                    }
                    HStack {
                        Image(systemName: "3.circle.fill")
                            .foregroundStyle(.orange)
                        Text("Review and select items")
                    }
                    HStack {
                        Image(systemName: "4.circle.fill")
                            .foregroundStyle(.orange)
                        Text("Tap \"Add to Amazon\" to open Amazon Fresh")
                    }
                } header: {
                    Text("How It Works")
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                        .foregroundStyle(.orange)
                }
            }
        }
    }
}
