package com.ngomten.app.editor

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * A design's config edited as JSON by dotted path ("headline", "cover.title"): the app changes only
 * the fields it knows, every other field (and any the server adds later) stays as it was.
 */
object ConfigPaths {
    fun get(config: JsonObject, path: String): JsonElement? {
        var node: JsonElement? = config
        for (key in path.split('.')) node = (node as? JsonObject)?.get(key) ?: return null
        return node
    }

    fun text(config: JsonObject, path: String): String = (get(config, path) as? JsonPrimitive)?.contentOrNull.orEmpty()

    /** A copy with the value at path set (objects on the way are created); null removes the field. */
    fun set(config: JsonObject, path: String, value: JsonElement?): JsonObject {
        val keys = path.split('.')
        fun put(node: JsonObject, i: Int): JsonObject {
            val key = keys[i]
            val map = node.toMutableMap()
            if (i == keys.lastIndex) {
                // Kotlin null drops the key; JsonNull is kept (null means "sampai akhir video" for durations).
                if (value == null) map.remove(key) else map[key] = value
            } else {
                map[key] = put(node[key] as? JsonObject ?: JsonObject(emptyMap()), i + 1)
            }
            return JsonObject(map)
        }
        return put(config, 0)
    }
}
