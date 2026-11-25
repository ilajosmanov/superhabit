package app.reprepgo.ttsvoices

import android.speech.tts.TextToSpeech
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TtsVoicesModule : Module() {
  override fun definition() =
    ModuleDefinition {
      Name("TtsVoices")

      AsyncFunction("installed") { promise: Promise ->
        lateinit var engine: TextToSpeech
        engine = TextToSpeech(appContext.reactContext) { status ->
          val names = if (status == TextToSpeech.SUCCESS) {
            engine.voices
              .orEmpty()
              .filter { TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features && !it.isNetworkConnectionRequired }
              .map { it.name }
          } else {
            null
          }
          engine.shutdown()
          promise.resolve(names)
        }
      }
    }
}
