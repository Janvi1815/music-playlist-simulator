#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define WASM_EXPORT EMSCRIPTEN_KEEPALIVE
#else
#define WASM_EXPORT
#endif

typedef struct SongNode {
    int id;
    char title[128];
    char artist[96];
    char src[256];
    struct SongNode* prev;
    struct SongNode* next;
} SongNode;

static SongNode* head = NULL;
static SongNode* current = NULL;
static int song_count = 0;
static char json_buffer[65536];

static void safe_copy(char* dst, const char* src, size_t max_len) {
    if (!src) {
        dst[0] = '\0';
        return;
    }
    strncpy(dst, src, max_len - 1);
    dst[max_len - 1] = '\0';
}

static void json_escape_copy(char* dst, const char* src, size_t max_len) {
    size_t j = 0;
    for (size_t i = 0; src[i] != '\0' && j + 4 < max_len; i++) {
        unsigned char c = (unsigned char)src[i];
        if (c == '"' || c == '\\') {
            dst[j++] = '\\';
            dst[j++] = (char)c;
        } else if (c == '\n') {
            dst[j++] = '\\';
            dst[j++] = 'n';
        } else if (c >= 32) {
            dst[j++] = (char)c;
        }
    }
    dst[j] = '\0';
}

WASM_EXPORT
int add_song(int id, const char* title, const char* artist, const char* src) {
    if (!title || title[0] == '\0') return 0;

    SongNode* node = (SongNode*)malloc(sizeof(SongNode));
    if (!node) return 0;

    node->id = id;
    safe_copy(node->title, title, sizeof(node->title));
    safe_copy(node->artist, (artist && artist[0]) ? artist : "Unknown Artist", sizeof(node->artist));
    safe_copy(node->src, src ? src : "", sizeof(node->src));

    if (head == NULL) {
        head = node;
        node->next = node;
        node->prev = node;
        current = node;
    } else {
        SongNode* tail = head->prev;
        tail->next = node;
        node->prev = tail;
        node->next = head;
        head->prev = node;
    }

    song_count++;
    return 1;
}

WASM_EXPORT
int delete_song(int id) {
    if (head == NULL) return 0;

    SongNode* temp = head;
    for (int i = 0; i < song_count; i++) {
        if (temp->id == id) {
            if (song_count == 1) {
                free(temp);
                head = NULL;
                current = NULL;
                song_count = 0;
                return 1;
            }

            temp->prev->next = temp->next;
            temp->next->prev = temp->prev;

            if (temp == head) {
                head = temp->next;
            }
            if (temp == current) {
                current = temp->next;
            }

            free(temp);
            song_count--;
            return 1;
        }
        temp = temp->next;
    }
    return 0;
}

WASM_EXPORT
int play_current_song(void) {
    return current ? current->id : -1;
}

WASM_EXPORT
int next_song(void) {
    if (!current) return -1;
    current = current->next;
    return current->id;
}

WASM_EXPORT
int prev_song(void) {
    if (!current) return -1;
    current = current->prev;
    return current->id;
}

WASM_EXPORT
int set_current_by_id(int id) {
    if (!head) return -1;
    SongNode* temp = head;
    for (int i = 0; i < song_count; i++) {
        if (temp->id == id) {
            current = temp;
            return current->id;
        }
        temp = temp->next;
    }
    return -1;
}

WASM_EXPORT
int search_song(const char* query) {
    if (!head || !query || query[0] == '\0') return -1;
    SongNode* temp = head;
    for (int i = 0; i < song_count; i++) {
        if (strstr(temp->title, query) != NULL || strstr(temp->artist, query) != NULL) {
            current = temp;
            return temp->id;
        }
        temp = temp->next;
    }
    return -1;
}

WASM_EXPORT
int get_song_count(void) {
    return song_count;
}

WASM_EXPORT
const char* get_playlist_json(void) {
    size_t offset = 0;
    offset += (size_t)snprintf(
        json_buffer + offset,
        sizeof(json_buffer) - offset,
        "{\"currentId\":%d,\"songs\":[",
        current ? current->id : -1
    );

    SongNode* temp = head;
    for (int i = 0; i < song_count; i++) {
        char esc_title[256];
        char esc_artist[200];
        char esc_src[512];
        json_escape_copy(esc_title, temp->title, sizeof(esc_title));
        json_escape_copy(esc_artist, temp->artist, sizeof(esc_artist));
        json_escape_copy(esc_src, temp->src, sizeof(esc_src));

        offset += (size_t)snprintf(
            json_buffer + offset,
            sizeof(json_buffer) - offset,
            "%s{\"id\":%d,\"title\":\"%s\",\"artist\":\"%s\",\"src\":\"%s\"}",
            (i == 0) ? "" : ",",
            temp->id,
            esc_title,
            esc_artist,
            esc_src
        );
        temp = temp->next;
    }

    snprintf(json_buffer + offset, sizeof(json_buffer) - offset, "]}");
    return json_buffer;
}
