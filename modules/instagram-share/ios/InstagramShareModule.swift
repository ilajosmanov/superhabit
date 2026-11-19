import ExpoModulesCore
import UIKit

struct ShareOptions: Record {
  @Field var appId: String = ""
  @Field var stickerUri: URL?
}

public final class InstagramShareModule: Module {
  public func definition() -> ModuleDefinition {
    Name("InstagramShare")

    AsyncFunction("isInstalled") { () -> Bool in
      MainActor.assumeIsolated { UIApplication.shared.canOpenURL(URL(string: "instagram-stories://share")!) }
    }.runOnQueue(.main)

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

private let maxBytes = 50 * 1024 * 1024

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
