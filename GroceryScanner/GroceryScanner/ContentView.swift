import SwiftUI

enum AppState {
    case idle
    case processing
    case done([GroceryItem])
    case error(String)
}

struct ContentView: View {
    @AppStorage("claude_api_key") private var apiKey: String = ""
    @AppStorage("use_vision_for_parsing") private var useVisionForParsing: Bool = true

    @State private var appState: AppState = .idle
    @State private var capturedImage: UIImage? = nil
    @State private var groceryItems: [GroceryItem] = []
    @State private var processingStep: String = ""

    @State private var showCamera = false
    @State private var showPhotoPicker = false
    @State private var showSettings = false
    @State private var showImagePreview = false
    @State private var showCartConfirmation = false

    private let ocrService = OCRService()
    private var claudeService: ClaudeService? {
        apiKey.isEmpty ? nil : ClaudeService(apiKey: apiKey)
    }
    private let amazonService = AmazonService()

    var body: some View {
        NavigationStack {
            Group {
                switch appState {
                case .idle:
                    idleView
                case .processing:
                    processingView
                case .done:
                    GroceryListView(
                        items: $groceryItems,
                        onAddToCart: addToAmazonCart,
                        onSearchItem: { item in amazonService.searchAmazonFresh(for: item) },
                        onReset: resetToIdle
                    )
                case .error(let message):
                    errorView(message: message)
                }
            }
            .navigationTitle("Grocery Scanner")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(action: { showSettings = true }) {
                        Image(systemName: "gear")
                    }
                    .foregroundStyle(.orange)
                }
                if case .done = appState {
                    ToolbarItem(placement: .topBarLeading) {
                        Button(action: resetToIdle) {
                            Image(systemName: "camera.fill")
                        }
                        .foregroundStyle(.orange)
                    }
                }
            }
        }
        .sheet(isPresented: $showCamera) {
            CameraView(capturedImage: $capturedImage)
                .ignoresSafeArea()
        }
        .sheet(isPresented: $showPhotoPicker) {
            PhotoPickerView(selectedImage: $capturedImage)
        }
        .sheet(isPresented: $showSettings) {
            SettingsView()
        }
        .onChange(of: capturedImage) { _, newImage in
            if let image = newImage {
                Task { await processImage(image) }
            }
        }
        .alert("Add to Amazon Cart?", isPresented: $showCartConfirmation) {
            Button("Open Amazon Fresh") {
                amazonService.addItemsToAmazonCart(groceryItems)
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            let count = groceryItems.filter { $0.isSelected }.count
            Text("This will open Amazon Fresh in your browser with \(count) items ready to add to your cart.")
        }
    }

    // MARK: - Subviews

    private var idleView: some View {
        VStack(spacing: 32) {
            Spacer()

            // App icon / hero area
            VStack(spacing: 16) {
                ZStack {
                    Circle()
                        .fill(Color.orange.opacity(0.15))
                        .frame(width: 120, height: 120)
                    Image(systemName: "list.bullet.rectangle.portrait")
                        .font(.system(size: 52))
                        .foregroundStyle(.orange)
                }

                VStack(spacing: 6) {
                    Text("Grocery Scanner")
                        .font(.title.bold())
                    Text("Snap a photo of your grocery list\nand add items directly to Amazon")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
            }

            // API key warning
            if apiKey.isEmpty {
                HStack(spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(.orange)
                    Text("Set your Claude API key in Settings to get started")
                        .font(.subheadline)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 12)
                .background(Color.orange.opacity(0.1))
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .padding(.horizontal)
                .onTapGesture { showSettings = true }
            }

            // Action buttons
            VStack(spacing: 14) {
                Button(action: { showCamera = true }) {
                    Label("Take Photo", systemImage: "camera.fill")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding()
                        .background(apiKey.isEmpty ? Color.gray : Color.orange)
                        .foregroundStyle(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                }
                .disabled(apiKey.isEmpty)

                Button(action: { showPhotoPicker = true }) {
                    Label("Choose from Library", systemImage: "photo.on.rectangle")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .padding()
                        .background(apiKey.isEmpty ? Color.gray.opacity(0.3) : Color.orange.opacity(0.15))
                        .foregroundStyle(apiKey.isEmpty ? .secondary : .orange)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                }
                .disabled(apiKey.isEmpty)
            }
            .padding(.horizontal, 24)

            Spacer()

            // How it works
            VStack(alignment: .leading, spacing: 10) {
                Text("How it works")
                    .font(.caption.bold())
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 24)

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 12) {
                        ForEach(howItWorksSteps, id: \.title) { step in
                            HowItWorksCard(step: step)
                        }
                    }
                    .padding(.horizontal, 24)
                }
            }
            .padding(.bottom, 24)
        }
    }

    private var processingView: some View {
        VStack(spacing: 24) {
            Spacer()

            if let image = capturedImage {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .frame(maxHeight: 260)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16)
                            .stroke(Color.orange.opacity(0.4), lineWidth: 2)
                    )
                    .padding(.horizontal)
            }

            VStack(spacing: 12) {
                ProgressView()
                    .scaleEffect(1.4)
                    .tint(.orange)

                Text(processingStep)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .animation(.default, value: processingStep)
            }
            .padding()

            Spacer()
        }
    }

    private func errorView(message: String) -> some View {
        VStack(spacing: 24) {
            Spacer()

            Image(systemName: "exclamationmark.circle.fill")
                .font(.system(size: 64))
                .foregroundStyle(.red.opacity(0.8))

            VStack(spacing: 8) {
                Text("Something went wrong")
                    .font(.title3.bold())
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal)
            }

            VStack(spacing: 12) {
                Button("Try Again") {
                    capturedImage = nil
                    appState = .idle
                }
                .font(.headline)
                .frame(maxWidth: .infinity)
                .padding()
                .background(Color.orange)
                .foregroundStyle(.white)
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .padding(.horizontal, 24)

                if apiKey.isEmpty {
                    Button("Open Settings") { showSettings = true }
                        .foregroundStyle(.orange)
                }
            }

            Spacer()
        }
    }

    // MARK: - Actions

    private func processImage(_ image: UIImage) async {
        guard let service = claudeService else {
            appState = .error("No Claude API key. Please add one in Settings.")
            return
        }

        appState = .processing
        capturedImage = image

        do {
            let items: [GroceryItem]

            if useVisionForParsing {
                processingStep = "Sending image to Claude AI..."
                items = try await service.parseGroceryItemsFromImage(image)
            } else {
                processingStep = "Recognizing text..."
                let text = try await ocrService.recognizeText(from: image)

                processingStep = "Parsing grocery items with Claude..."
                items = try await service.parseGroceryItems(from: text)
            }

            if items.isEmpty {
                appState = .error("No grocery items were found in this image. Make sure the list is clearly visible.")
            } else {
                groceryItems = items
                appState = .done(items)
            }
        } catch {
            appState = .error(error.localizedDescription)
        }
    }

    private func addToAmazonCart() {
        showCartConfirmation = true
    }

    private func resetToIdle() {
        capturedImage = nil
        groceryItems = []
        appState = .idle
    }

    // MARK: - Data

    private var howItWorksSteps: [HowItWorksStep] {
        [
            HowItWorksStep(icon: "camera.fill", title: "Snap", description: "Take a photo of any grocery list"),
            HowItWorksStep(icon: "sparkles", title: "AI Parse", description: "Claude reads and organizes every item"),
            HowItWorksStep(icon: "checkmark.circle.fill", title: "Review", description: "Edit, deselect, or remove items"),
            HowItWorksStep(icon: "cart.fill", title: "Shop", description: "Opens Amazon Fresh with all items")
        ]
    }
}

struct HowItWorksStep {
    let icon: String
    let title: String
    let description: String
}

struct HowItWorksCard: View {
    let step: HowItWorksStep

    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: step.icon)
                .font(.title2)
                .foregroundStyle(.orange)
                .frame(height: 32)
            Text(step.title)
                .font(.caption.bold())
            Text(step.description)
                .font(.caption2)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .frame(width: 90)
        }
        .padding(.vertical, 14)
        .padding(.horizontal, 10)
        .background(Color(.secondarySystemBackground))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .frame(width: 110)
    }
}
