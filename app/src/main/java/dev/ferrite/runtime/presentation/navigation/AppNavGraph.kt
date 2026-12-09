package dev.ferrite.runtime.presentation.navigation

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Memory
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import dev.ferrite.runtime.presentation.chat.ChatScreen
import dev.ferrite.runtime.presentation.chat.ChatViewModel
import dev.ferrite.runtime.presentation.components.RamTelemetryBar
import dev.ferrite.runtime.presentation.models.ModelManagerScreen
import dev.ferrite.runtime.presentation.models.ModelManagerViewModel
import dev.ferrite.runtime.presentation.theme.AmoledBlack
import dev.ferrite.runtime.presentation.theme.CarbonSurface
import dev.ferrite.runtime.presentation.theme.IndigoAccent
import dev.ferrite.runtime.presentation.theme.InkMuted
import dev.ferrite.runtime.presentation.vision.VisionVoiceScreen
import dev.ferrite.runtime.presentation.vision.VisionVoiceViewModel
import kotlinx.coroutines.flow.StateFlow

data class SharedIncomingPayload(
    val text: String? = null,
    val imageUri: Uri? = null
)

private enum class FerriteDestination(
    val route: String,
    val label: String,
    val icon: ImageVector
) {
    CHAT("chat", "Chat", Icons.Outlined.ChatBubbleOutline),
    VISION("vision", "Vision & Voice", Icons.Outlined.CameraAlt),
    MODELS("models", "Models", Icons.Outlined.Memory)
}

@Composable
fun AppNavGraph(
    sharedPayloadFlow: StateFlow<SharedIncomingPayload?>,
    onConsumeSharedPayload: () -> Unit
) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route ?: FerriteDestination.CHAT.route

    val chatViewModel: ChatViewModel = hiltViewModel()
    val visionViewModel: VisionVoiceViewModel = hiltViewModel()
    val modelManagerViewModel: ModelManagerViewModel = hiltViewModel()

    val runtimeState by chatViewModel.runtimeState.collectAsStateWithLifecycle()
    val sharedPayload by sharedPayloadFlow.collectAsStateWithLifecycle()

    LaunchedEffect(sharedPayload) {
        val payload = sharedPayload ?: return@LaunchedEffect
        payload.text?.let { chatViewModel.injectExternalText(it) }
        payload.imageUri?.let { chatViewModel.attachImageUri(it) }
        navController.navigate(FerriteDestination.CHAT.route) {
            popUpTo(navController.graph.findStartDestination().id) { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
        onConsumeSharedPayload()
    }

    Scaffold(
        containerColor = AmoledBlack,
        topBar = {
            RamTelemetryBar(
                runtimeState = runtimeState,
                onUnloadClick = chatViewModel::unloadModel,
                onBuildDiagnostics = chatViewModel::buildDiagnostics
            )
        },
        bottomBar = {
            NavigationBar(containerColor = CarbonSurface) {
                FerriteDestination.entries.forEach { dest ->
                    val selected = currentRoute == dest.route
                    NavigationBarItem(
                        selected = selected,
                        onClick = {
                            navController.navigate(dest.route) {
                                popUpTo(navController.graph.findStartDestination().id) {
                                    saveState = true
                                }
                                launchSingleTop = true
                                restoreState = true
                            }
                        },
                        icon = { Icon(dest.icon, contentDescription = dest.label) },
                        label = { Text(dest.label) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = IndigoAccent,
                            selectedTextColor = IndigoAccent,
                            unselectedIconColor = InkMuted,
                            unselectedTextColor = InkMuted,
                            indicatorColor = AmoledBlack
                        )
                    )
                }
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(AmoledBlack)
                .padding(innerPadding)
        ) {
            NavHost(
                navController = navController,
                startDestination = FerriteDestination.CHAT.route
            ) {
                composable(FerriteDestination.CHAT.route) {
                    ChatScreen(viewModel = chatViewModel)
                }
                composable(FerriteDestination.VISION.route) {
                    VisionVoiceScreen(
                        viewModel = visionViewModel,
                        onSendTextToChat = { extracted ->
                            chatViewModel.injectExternalText(extracted)
                            navController.navigate(FerriteDestination.CHAT.route) {
                                popUpTo(navController.graph.findStartDestination().id) { saveState = true }
                                launchSingleTop = true
                                restoreState = true
                            }
                        }
                    )
                }
                composable(FerriteDestination.MODELS.route) {
                    ModelManagerScreen(viewModel = modelManagerViewModel)
                }
            }
        }
    }
}
