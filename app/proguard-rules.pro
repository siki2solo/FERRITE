# Ferrite On-Device AI Runtime ProGuard / R8 Keep Rules
-keep class dev.ferrite.runtime.data.engine.LlamaCppEngineImpl { *; }
-keep class dev.ferrite.runtime.data.engine.LlamaCppEngineImpl$* { *; }
-keep class com.google.ai.edge.litertlm.** { *; }
-keep class com.k2fsa.sherpa.onnx.** { *; }
-keep class com.google.mlkit.vision.text.** { *; }
-keep class ai.onnxruntime.** { *; }
-dontwarn com.k2fsa.sherpa.onnx.**
