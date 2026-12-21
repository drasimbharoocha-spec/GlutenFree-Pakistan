# Implementation status

This describes the current codebase, not a claim that the app has been publicly released.

| Area | State |
|---|---|
| Five public statuses | Implemented |
| Labeled GF benchmark | Maps to Evidence-based; records manufacturer/package/product-specific claim, not independent certification |
| English / Urdu interface | Implemented; search supports English, Urdu and Roman Urdu aliases |
| Home and eight consumer sections | Implemented |
| Offline local catalogue and data sync | Implemented; hosting must be enabled before remote updates work |
| Favourites and shopping list | Stored locally |
| Product details and sources | Implemented; unknown details remain Not recorded |
| Product photos | Exact images only where matched to a precise SKU; otherwise a placeholder |
| Manual barcode lookup | Implemented |
| Ingredient/allergen label OCR | Online OCR reads English text locally, offers editable text and known ingredient matches; no verdict |
| Camera barcode recognition | Not included |
| Urdu OCR | Not included in this release |
| Learning / recipes | Ingredient guide exists; recipe content still sparse |
| News and updates | Section exists; no news feed yet |
| Restaurants and street food | Current gathered leads included where available; several entries remain Unverified |
| Medicines and personal care | Current research leads included; exact formulation is not a treatment recommendation |
| Notifications, accounts, admin and intelligence engine | Not implemented |
| Android APK | WebView shell and GitHub Actions build workflow; a real-device installation test is still required |
| Public website | GitHub Pages workflow added; Pages must be enabled in repository settings |

## Catalogue

The app build imports the original workbook and 214 additional product records from the updated workbook, plus the current medicine and outlet research leads. The latest workbook's changed classifications are applied as overrides. Retail prices are not displayed or included in the consumer catalogue bundle.

Product detail pages show pack, manufacturer, label information, sources and status when recorded. The workbook does not contain complete ingredients, allergen statements, barcodes, manufacturing countries or exact packaging photos for every item. Missing facts are explicitly shown as Not recorded.
