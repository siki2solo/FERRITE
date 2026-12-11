package dev.ferrite.asm.presentation.navigation

import android.net.Uri
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import dev.ferrite.asm.presentation.chat.ChatScreen
import dev.ferrite.asm.presentation.models.ModelManagerScreen
import dev.ferrite.asm.presentation.theme.AccentIndigo
import dev.ferrite.asm.presentation.theme.PitchBlack
import dev.ferrite.asm.presentation.theme.SurfaceObsidian
import dev.ferrite.asm.presentation.theme.TextMuted

private enum class AsmTab(val route: String, val label: String, val icon: ImageVector) {
    CHAT("chat", "Chat", Icons.Outlined.ChatBubbleOutline),
    MODELS("models", "Models", Icons.Outlined.Layers),
}

@Composable
fun AppNavGraph(
    incomingSharedText: String?,
    onConsumeSharedText: () -> Unit,
    incomingSharedImageUri: Uri?,
    onConsumeSharedImageUri: () -> Unit,
) {
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route

    Scaffold(
        containerColor = PitchBlack,
        bottomBar = {
            NavigationBar(containerColor = SurfaceObsidian) {
                AsmTab.entries.forEach { tab ->
                    val selected = currentRoute == tab.route
                    NavigationBarItem(
                        selected = selected,
                        onClick = {
                            navController.navigate(tab.route) {
                                popUpTo(navController.graph.findStartDestination().id) {
                                    saveState = true
                                }
                                launchSingleTop = true
                                restoreState = true
                            }
                        },
                        icon = { Icon(tab.icon, contentDescription = tab.label) },
                        label = { Text(tab.label) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = AccentIndigo,
                            selectedTextColor = AccentIndigo,
                            unselectedIconColor = TextMuted,
                            unselectedTextColor = TextMuted,
                            indicatorColor = PitchBlack,
                        ),
                    )
                }
            }
        },
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = AsmTab.CHAT.route,
            modifier = Modifier.padding(innerPadding),
        ) {
            composable(AsmTab.CHAT.route) {
                ChatScreen(
                    incomingSharedText = incomingSharedText,
                    onConsumeSharedText = onConsumeSharedText,
                    incomingSharedImageUri = incomingSharedImageUri,
                    onConsumeSharedImageUri = onConsumeSharedImageUri,
                )
            }
            composable(AsmTab.MODELS.route) {
                ModelManagerScreen()
            }
        }
    }
}
