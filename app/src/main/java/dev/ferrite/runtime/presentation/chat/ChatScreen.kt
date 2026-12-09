package dev.ferrite.runtime.presentation.chat

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.ferrite.runtime.domain.model.ChatMessage
import dev.ferrite.runtime.domain.model.RuntimeState
import dev.ferrite.runtime.presentation.components.ThinkingAccordion
import dev.ferrite.runtime.presentation.theme.AmoledBlack
import dev.ferrite.runtime.presentation.theme.CarbonSurface
import dev.ferrite.runtime.presentation.theme.HairlineBorder
import dev.ferrite.runtime.presentation.theme.IndigoAccent
import dev.ferrite.runtime.presentation.theme.InkMuted
import dev.ferrite.runtime.presentation.theme.InkPrimary
import dev.ferrite.runtime.presentation.theme.ObsidianSurface

@Composable
fun ChatScreen(
    viewModel: ChatViewModel,
    modifier: Modifier = Modifier
) {
    val messages by viewModel.messages.collectAsStateWithLifecycle()
    val draft by viewModel.draft.collectAsStateWithLifecycle()
    val runtimeState by viewModel.runtimeState.collectAsStateWithLifecycle()
    val attachedImageLabel by viewModel.attachedImageLabel.collectAsStateWithLifecycle()
    val indexedDocs by viewModel.indexedDocuments.collectAsStateWithLifecycle()

    val imagePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri != null) viewModel.attachImageUri(uri)
    }

    val txtDocPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) viewModel.importRagTextDocument(uri)
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AmoledBlack)
    ) {
        if (indexedDocs.isNotEmpty()) {
            Text(
                text = "RAG Store: ${indexedDocs.joinToString(" · ")}",
                color = InkMuted,
                fontSize = 11.sp,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
            )
        }

        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(horizontal = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            if (messages.isEmpty()) {
                item {
                    Surface(
                        color = CarbonSurface,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, HairlineBorder),
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 12.dp)
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(
                                text = "Offline Chat Ready",
                                color = InkPrimary,
                                fontSize = 14.sp
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "Send a message to auto-load your active workspace model, attach an image for Gemma 4 E2B, or import a .txt file into local SQLite RAG.",
                                color = InkMuted,
                                fontSize = 12.sp,
                                lineHeight = 18.sp
                            )
                        }
                    }
                }
            }

            items(messages, key = { it.id }) { msg ->
                val isUser = msg.role == ChatMessage.Role.USER
                Surface(
                    color = if (isUser) ObsidianSurface else CarbonSurface,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, if (isUser) IndigoAccent.copy(alpha = 0.4f) else HairlineBorder),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(12.dp)) {
                        if (!msg.attachmentLabel.isNullOrBlank()) {
                            Text(
                                text = "Attachment: ${msg.attachmentLabel}",
                                color = IndigoAccent,
                                fontSize = 11.sp
                            )
                            Spacer(modifier = Modifier.height(4.dp))
                        }

                        if (!msg.thinkingTrace.isNullOrBlank()) {
                            ThinkingAccordion(thinkingText = msg.thinkingTrace)
                            Spacer(modifier = Modifier.height(8.dp))
                        }

                        Text(
                            text = msg.content.ifBlank { "..." },
                            color = InkPrimary,
                            fontSize = 14.sp,
                            lineHeight = 20.sp
                        )

                        if (msg.role == ChatMessage.Role.ASSISTANT && (msg.tokensPerSec != null || msg.ragSources.isNotEmpty())) {
                            Spacer(modifier = Modifier.height(6.dp))
                            val metaParts = buildList {
                                msg.modelLabel?.let { add(it) }
                                msg.tokensPerSec?.takeIf { it > 0.1 }?.let { add("%.1f tok/s".format(it)) }
                                if (msg.ragSources.isNotEmpty()) add("RAG: ${msg.ragSources.joinToString()}")
                            }
                            Text(
                                text = metaParts.joinToString(" · "),
                                style = TextStyle(
                                    fontFamily = FontFamily.Monospace,
                                    fontSize = 11.sp,
                                    fontFeatureSettings = "tnum",
                                    color = InkMuted
                                )
                            )
                        }
                    }
                }
            }
        }

        if (attachedImageLabel != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = "Image attached: $attachedImageLabel",
                    color = IndigoAccent,
                    fontSize = 12.sp
                )
                IconButton(onClick = { viewModel.clearAttachment() }) {
                    Icon(Icons.Outlined.Close, contentDescription = "Remove image", tint = InkMuted)
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = { imagePicker.launch("image/*") }) {
                Icon(Icons.Outlined.Image, contentDescription = "Attach image", tint = InkMuted)
            }
            IconButton(onClick = { txtDocPicker.launch(arrayOf("text/plain")) }) {
                Icon(Icons.Outlined.AttachFile, contentDescription = "Import .txt for RAG", tint = InkMuted)
            }

            OutlinedTextField(
                value = draft,
                onValueChange = viewModel::onDraftChange,
                modifier = Modifier.weight(1f),
                placeholder = { Text("Prompt local model...", color = InkMuted, fontSize = 13.sp) },
                singleLine = false,
                maxLines = 4,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = IndigoAccent,
                    unfocusedBorderColor = HairlineBorder,
                    focusedTextColor = InkPrimary,
                    unfocusedTextColor = InkPrimary,
                    focusedContainerColor = CarbonSurface,
                    unfocusedContainerColor = CarbonSurface
                )
            )

            Spacer(modifier = Modifier.width(4.dp))

            val isGenerating = runtimeState.status == RuntimeState.Status.GENERATING
            IconButton(
                onClick = { if (isGenerating) viewModel.stopGeneration() else viewModel.sendPrompt() }
            ) {
                Icon(
                    imageVector = if (isGenerating) Icons.Outlined.Stop else Icons.AutoMirrored.Outlined.Send,
                    contentDescription = if (isGenerating) "Stop generation" else "Send prompt",
                    tint = IndigoAccent
                )
            }
        }
    }
}
