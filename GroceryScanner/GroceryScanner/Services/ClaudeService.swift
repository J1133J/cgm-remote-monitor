import Foundation
import UIKit

final class ClaudeService {
    private let apiKey: String
    private let endpoint = URL(string: "https://api.anthropic.com/v1/messages")!

    init(apiKey: String) {
        self.apiKey = apiKey
    }

    // Parse grocery items from raw OCR text using Claude
    func parseGroceryItems(from ocrText: String) async throws -> [GroceryItem] {
        let prompt = """
        You are a grocery list parser. The following text was extracted via OCR from a handwritten or printed grocery list.
        Parse it into structured grocery items.

        OCR Text:
        \(ocrText)

        Return a JSON object with this exact structure (no markdown, just raw JSON):
        {
          "items": [
            {"name": "item name", "quantity": "2", "unit": "lbs"},
            {"name": "another item", "quantity": null, "unit": null}
          ]
        }

        Rules:
        - Clean up OCR errors and normalize item names
        - Separate quantity/unit from item name when present
        - quantity and unit are optional (null if not specified)
        - Return only valid grocery items, ignore headers/titles like "Shopping List"
        - Normalize names to standard grocery item names (e.g. "mlk" -> "milk")
        """

        let request = buildTextRequest(prompt: prompt)
        let data = try await performRequest(request)
        return try parseItemsFromResponse(data)
    }

    // Parse grocery items directly from an image using Claude's vision
    func parseGroceryItemsFromImage(_ image: UIImage) async throws -> [GroceryItem] {
        guard let imageData = image.jpegData(compressionQuality: 0.8) else {
            throw ClaudeError.invalidImage
        }
        let base64Image = imageData.base64EncodedString()

        let prompt = """
        You are a grocery list scanner. This image contains a grocery list (handwritten or printed).
        Extract all grocery items and return a JSON object with this exact structure (no markdown, just raw JSON):
        {
          "items": [
            {"name": "item name", "quantity": "2", "unit": "lbs"},
            {"name": "another item", "quantity": null, "unit": null}
          ]
        }

        Rules:
        - Extract every item you can identify
        - Separate quantity/unit from item name when present
        - quantity and unit are optional (null if not specified)
        - Return only actual grocery items, skip headers like "Shopping List", dates, etc.
        - Normalize item names to standard grocery names
        """

        let request = buildVisionRequest(prompt: prompt, base64Image: base64Image, mediaType: "image/jpeg")
        let data = try await performRequest(request)
        return try parseItemsFromResponse(data)
    }

    private func buildTextRequest(prompt: String) -> URLRequest {
        var urlRequest = URLRequest(url: endpoint)
        urlRequest.httpMethod = "POST"
        urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        urlRequest.setValue(apiKey, forHTTPHeaderField: "x-api-key")
        urlRequest.setValue("2023-06-01", forHTTPHeaderField: "anthropic-version")

        let body: [String: Any] = [
            "model": "claude-opus-4-6",
            "max_tokens": 2048,
            "thinking": ["type": "adaptive"],
            "messages": [
                [
                    "role": "user",
                    "content": [
                        ["type": "text", "text": prompt]
                    ]
                ]
            ]
        ]

        urlRequest.httpBody = try? JSONSerialization.data(withJSONObject: body)
        return urlRequest
    }

    private func buildVisionRequest(prompt: String, base64Image: String, mediaType: String) -> URLRequest {
        var urlRequest = URLRequest(url: endpoint)
        urlRequest.httpMethod = "POST"
        urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        urlRequest.setValue(apiKey, forHTTPHeaderField: "x-api-key")
        urlRequest.setValue("2023-06-01", forHTTPHeaderField: "anthropic-version")

        let body: [String: Any] = [
            "model": "claude-opus-4-6",
            "max_tokens": 2048,
            "thinking": ["type": "adaptive"],
            "messages": [
                [
                    "role": "user",
                    "content": [
                        [
                            "type": "image",
                            "source": [
                                "type": "base64",
                                "media_type": mediaType,
                                "data": base64Image
                            ]
                        ],
                        ["type": "text", "text": prompt]
                    ]
                ]
            ]
        ]

        urlRequest.httpBody = try? JSONSerialization.data(withJSONObject: body)
        return urlRequest
    }

    private func performRequest(_ request: URLRequest) async throws -> Data {
        let (data, response) = try await URLSession.shared.data(for: request)

        guard let httpResponse = response as? HTTPURLResponse else {
            throw ClaudeError.invalidResponse
        }

        guard httpResponse.statusCode == 200 else {
            let errorBody = String(data: data, encoding: .utf8) ?? "Unknown error"
            throw ClaudeError.apiError(statusCode: httpResponse.statusCode, message: errorBody)
        }

        return data
    }

    private func parseItemsFromResponse(_ data: Data) throws -> [GroceryItem] {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let content = json["content"] as? [[String: Any]],
              let firstBlock = content.first(where: { $0["type"] as? String == "text" }),
              let text = firstBlock["text"] as? String else {
            throw ClaudeError.parseError("Could not extract text from Claude response")
        }

        // Extract JSON from the text response
        let jsonText = extractJSON(from: text)

        guard let jsonData = jsonText.data(using: .utf8),
              let parsed = try? JSONDecoder().decode(ParsedGroceryList.self, from: jsonData) else {
            throw ClaudeError.parseError("Could not parse grocery items from: \(jsonText)")
        }

        return parsed.items.map { item in
            GroceryItem(
                name: item.name,
                quantity: item.quantity,
                unit: item.unit,
                isSelected: true
            )
        }
    }

    private func extractJSON(from text: String) -> String {
        // Handle markdown code blocks
        if let range = text.range(of: "```json\n"),
           let endRange = text.range(of: "```", range: range.upperBound..<text.endIndex) {
            return String(text[range.upperBound..<endRange.lowerBound])
        }
        if let range = text.range(of: "```\n"),
           let endRange = text.range(of: "```", range: range.upperBound..<text.endIndex) {
            return String(text[range.upperBound..<endRange.lowerBound])
        }

        // Find raw JSON object
        if let start = text.firstIndex(of: "{"),
           let end = text.lastIndex(of: "}") {
            return String(text[start...end])
        }

        return text
    }
}

enum ClaudeError: LocalizedError {
    case invalidImage
    case invalidResponse
    case apiError(statusCode: Int, message: String)
    case parseError(String)

    var errorDescription: String? {
        switch self {
        case .invalidImage:
            return "Could not encode the image."
        case .invalidResponse:
            return "Invalid response from Claude API."
        case .apiError(let code, let message):
            if code == 401 {
                return "Invalid API key. Please check your Claude API key in Settings."
            }
            return "Claude API error (\(code)): \(message)"
        case .parseError(let msg):
            return "Could not parse grocery items: \(msg)"
        }
    }
}
