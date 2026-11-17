import ExpoModulesCore
import UIKit

struct ShareOptions: Record {
  /// The Meta App ID Instagram checks the share against.
  @Field var appId: String = ""
  /// A PNG or JPEG laid over the video as a sticker the user can move.
  @Field var stickerUri: URL?
}

/// Meta's documented URL schemes: the video goes on the pasteboard, then instagram-stories:// or
/// instagram-reels:// opens the editor that reads it
/// (https://developers.facebook.com/documentation/instagram-platform/sharing-to-stories,
/// https://developers.facebook.com/documentation/ios/sharing-to-reels-instagram).
/// Both schemes are listed in the app's LSApplicationQueriesSchemes (app.json), or canOpenURL says no.
public final class InstagramShareModule: Module {
  public func definition() -> ModuleDefinition {
    Name("InstagramShare")

    AsyncFunction("isInstalled") { () -> Bool in
      MainActor.assumeIsolated { UIApplication.shared.canOpenURL(URL(string: "instagram-stories://share")!) }
    }.runOnQueue(.main)

    // Read off the main queue (a minute of video is ~19 MB), then hand over on it.
    AsyncFunction("shareToStory") { (uri: URL, options: ShareOptions, promise: Promise) in
      var query = URLComponents(string: "instagram-stories://share")!
      query.queryItems = [URLQueryItem(name: "source_application", value: options.appId)]
      share(uri, sticker: options.stickerUri, extra: [:], open: query.url!, promise: promise)
    }

    AsyncFunction("shareToReel") { (uri: URL, options: ShareOptions, promise: Promise) in
      share(
        uri,
        sticker: options.stickerUri,
        extra: ["com.instagram.sharedSticker.appID": options.appId],
        open: URL(string: "instagram-reels://share")!,
        promise: promise
      )
    }
  }
}

/// Meta recommends under 50 MB; Instagram may drop a bigger pasteboard item without a word.
private let maxBytes = 50 * 1024 * 1024

/// Resolves "opened", "not-installed" or "failed"; Instagram reports nothing back once its editor is open.
private func share(
  _ uri: URL,
  sticker: URL?,
  extra: [String: Any],
  open url: URL,
  promise: Promise
) {
  guard let video = try? Data(contentsOf: uri, options: .mappedIfSafe), video.count <= maxBytes else {
    NSLog("[InstagramShare] could not read %@, or it is over 50 MB", uri.lastPathComponent)
    return promise.resolve("failed")
  }
  var item = extra
  item["com.instagram.sharedSticker.backgroundVideo"] = video
  if let sticker {
    guard let image = try? Data(contentsOf: sticker) else { return promise.resolve("failed") }
    item["com.instagram.sharedSticker.stickerImage"] = image
  }
  // shortcut: one pasteboard item holding every key, as Meta's Objective-C samples do; its Swift Reels
  // sample puts each key in an item of its own. Try that if Instagram opens without our App ID.
  let items = [item]
  Task { @MainActor in
    guard UIApplication.shared.canOpenURL(url) else { return promise.resolve("not-installed") }
    UIPasteboard.general.setItems(
      items,
      options: [.expirationDate: Date().addingTimeInterval(5 * 60)]
    )
    UIApplication.shared.open(url, options: [:]) { opened in
      promise.resolve(opened ? "opened" : "failed")
    }
  }
}
