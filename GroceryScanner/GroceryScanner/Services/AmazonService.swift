import Foundation
import UIKit

final class AmazonService {

    // Opens Amazon Fresh ingredient search for all selected items at once.
    // Uses Amazon's ingredient landing page which supports batch item search.
    func addItemsToAmazonCart(_ items: [GroceryItem]) {
        let selectedItems = items.filter { $0.isSelected }
        guard !selectedItems.isEmpty else { return }

        let itemNames = selectedItems.map { $0.displayName }
        openAmazonIngredientSearch(items: itemNames)
    }

    // Amazon's ingredient landing page — designed for recipe ingredients
    // but works perfectly for grocery lists too.
    // URL: https://www.amazon.com/afx/ingredients/landing?ingr=item1|item2|item3
    private func openAmazonIngredientSearch(items: [String]) {
        let joined = items.joined(separator: "|")
        guard let encoded = joined.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
              let url = URL(string: "https://www.amazon.com/afx/ingredients/landing?ingr=\(encoded)") else {
            return
        }
        UIApplication.shared.open(url)
    }

    // Open Amazon Fresh search for a single item
    func searchAmazonFresh(for item: GroceryItem) {
        let query = item.displayName
        guard let encoded = query.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed),
              let url = URL(string: "https://www.amazon.com/s?k=\(encoded)&i=amazonfresh") else {
            return
        }
        UIApplication.shared.open(url)
    }

    // Open the Amazon app directly (falls back to web)
    func openInAmazonApp(searchQuery: String) {
        let encoded = searchQuery.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? searchQuery

        // Try Amazon app URL scheme first
        if let appURL = URL(string: "com.amazon.mobile.shopping://www.amazon.com/s?k=\(encoded)"),
           UIApplication.shared.canOpenURL(appURL) {
            UIApplication.shared.open(appURL)
        } else if let webURL = URL(string: "https://www.amazon.com/s?k=\(encoded)&i=amazonfresh") {
            UIApplication.shared.open(webURL)
        }
    }
}
