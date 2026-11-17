package app.reprepgo.instagramshare

import androidx.core.content.FileProvider

/** A class of its own, so its manifest entry never collides with another library's FileProvider. */
class InstagramShareFileProvider : FileProvider()
