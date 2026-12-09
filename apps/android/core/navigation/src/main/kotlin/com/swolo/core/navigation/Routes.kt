package com.swolo.core.navigation

import kotlinx.serialization.Serializable

/**
 * Root-level destinations. Feature routes are added by the feature module that
 * owns them and registered by `:app`; features never import each other's routes.
 */
@Serializable
data object HomeRoute
