package dev.ferrite.asm

import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.mutableStateOf
import androidx.core.content.IntentCompat
import dev.ferrite.asm.presentation.navigation.AppNavGraph
import dev.ferrite.asm.presentation.theme.FerriteAsmTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    private val sharedTextState = mutableStateOf<String?>(null)
    private val sharedImageUriState = mutableStateOf<Uri?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.BLACK),
            navigationBarStyle = SystemBarStyle.dark(Color.BLACK),
        )
        handleIncomingIntent(intent)
        setContent {
            FerriteAsmTheme {
                AppNavGraph(
                    incomingSharedText = sharedTextState.value,
                    onConsumeSharedText = { sharedTextState.value = null },
                    incomingSharedImageUri = sharedImageUriState.value,
                    onConsumeSharedImageUri = { sharedImageUriState.value = null },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        val mime = intent.type.orEmpty()
        when {
            mime == "text/plain" -> {
                sharedTextState.value = intent.getStringExtra(Intent.EXTRA_TEXT)
            }
            mime.startsWith("image/") -> {
                sharedImageUriState.value = IntentCompat.getParcelableExtra(
                    intent,
                    Intent.EXTRA_STREAM,
                    Uri::class.java,
                )
            }
        }
    }
}
