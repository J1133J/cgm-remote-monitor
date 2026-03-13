# GroceryScanner — iOS App

An iPhone app that photographs a grocery list and automatically adds items to Amazon Fresh.

## Features

- **Photo or Camera** — Snap a photo or pick from your library
- **AI-Powered Parsing** — Claude claude-opus-4-6 reads handwritten or printed lists
- **On-Device OCR Fallback** — Apple Vision framework pre-processes text (optional)
- **Smart Item Extraction** — Separates quantities, units, and item names
- **Edit Before Adding** — Review, deselect, or rename items
- **Amazon Fresh Integration** — One tap opens Amazon with all items pre-loaded

## Setup

### Requirements

- Xcode 16+
- iOS 17+ device or simulator
- [Claude API key](https://console.anthropic.com) (claude-opus-4-6)
- [XcodeGen](https://github.com/yonaskolb/XcodeGen) (to generate the Xcode project)

### Install XcodeGen

```bash
brew install xcodegen
```

### Generate & Open the Project

```bash
cd GroceryScanner
xcodegen generate
open GroceryScanner.xcodeproj
```

### Configure Your API Key

1. Launch the app
2. Tap the gear icon (⚙️) in the top-right
3. Enter your Claude API key (`sk-ant-...`)
4. The key is stored securely in `UserDefaults` / `@AppStorage`

> **Tip:** For production use, store the key in the iOS Keychain instead of UserDefaults.

## How It Works

```
Photo → OCR (Vision) → Claude claude-opus-4-6 → Parsed Items → Amazon Fresh URL
```

1. User takes a photo of a grocery list
2. **(Mode A)** Image is sent directly to Claude's vision API
   **(Mode B)** Apple Vision OCR extracts text → text is sent to Claude
3. Claude returns a structured JSON list of grocery items with quantities/units
4. User can review, edit, and select items
5. Tap "Add to Amazon" → opens `amazon.com/afx/ingredients/landing?ingr=item1|item2|...`
6. Amazon Fresh shows matching products to add to cart

## Amazon Integration

Uses Amazon's **ingredient landing page** (`/afx/ingredients/landing`) which accepts a pipe-separated list of ingredient names and shows matching Amazon Fresh products. This is the same system used by Amazon's recipe feature.

Individual item search uses Amazon Fresh's search: `/s?k=ITEM&i=amazonfresh`

The app also supports the Amazon iOS app URL scheme: `com.amazon.mobile.shopping://`

## Project Structure

```
GroceryScanner/
├── GroceryScannerApp.swift       # App entry point
├── ContentView.swift             # Main state machine + navigation
├── Models/
│   └── GroceryItem.swift         # Data models + Codable types
├── Views/
│   ├── CameraView.swift          # UIImagePickerController + PHPickerViewController
│   ├── GroceryListView.swift     # Item list with selection, edit, delete
│   └── SettingsView.swift        # API key + parsing mode settings
├── Services/
│   ├── OCRService.swift          # Apple Vision text recognition
│   ├── ClaudeService.swift       # Claude API client (vision + text)
│   └── AmazonService.swift       # Amazon URL scheme + deep links
├── Assets.xcassets/
└── Info.plist                    # Camera/photo permissions
```

## Parsing Modes

| Mode | Description | Best For |
|------|-------------|----------|
| **Vision (default)** | Sends JPEG image directly to Claude | Handwritten lists, complex layouts |
| **OCR First** | Apple Vision extracts text, then Claude parses | Printed lists, saves API tokens |

Toggle in Settings → "Send Image to Claude".

## Privacy

- Camera and photo library access is requested only when needed
- API key is stored in `@AppStorage` (UserDefaults)
- Images are sent to `api.anthropic.com` over HTTPS only
- No data is stored or logged

## Cost Estimate

Each scan costs approximately:
- ~1,500–3,000 input tokens (image or text)
- ~200–400 output tokens (parsed JSON)
- ~$0.02–0.05 per scan with claude-opus-4-6
