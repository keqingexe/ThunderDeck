use glib::object::ObjectType;
use std::ffi::{c_char, c_int, c_void, CString};
use std::sync::OnceLock;

const GTK_LAYER_SHELL_LAYER_OVERLAY: c_int = 3;
const GTK_LAYER_SHELL_EDGE_LEFT: c_int = 0;
const GTK_LAYER_SHELL_EDGE_RIGHT: c_int = 1;
const GTK_LAYER_SHELL_EDGE_TOP: c_int = 2;
const GTK_LAYER_SHELL_EDGE_BOTTOM: c_int = 3;
const GTK_LAYER_SHELL_KEYBOARD_MODE_NONE: c_int = 0;

type InitFn = unsafe extern "C" fn(*mut c_void);
type SetLayerFn = unsafe extern "C" fn(*mut c_void, c_int);
type SetAnchorFn = unsafe extern "C" fn(*mut c_void, c_int, c_int);
type SetMarginFn = unsafe extern "C" fn(*mut c_void, c_int, c_int);
type SetExclusiveZoneFn = unsafe extern "C" fn(*mut c_void, c_int);
type SetKeyboardModeFn = unsafe extern "C" fn(*mut c_void, c_int);
type SetNamespaceFn = unsafe extern "C" fn(*mut c_void, *const c_char);

struct LayerShellApi {
    init: InitFn,
    set_layer: SetLayerFn,
    set_anchor: SetAnchorFn,
    set_margin: SetMarginFn,
    set_exclusive_zone: SetExclusiveZoneFn,
    set_keyboard_mode: SetKeyboardModeFn,
    set_namespace: Option<SetNamespaceFn>,
}

// Function pointers loaded from the shared library are immutable and safe to share across threads.
unsafe impl Send for LayerShellApi {}
unsafe impl Sync for LayerShellApi {}

static LAYER_SHELL_API: OnceLock<Option<LayerShellApi>> = OnceLock::new();

unsafe fn open_layer_shell_lib() -> *mut c_void {
    for name in ["libgtk-layer-shell.so.0", "libgtk-layer-shell.so"] {
        if let Ok(cname) = CString::new(name) {
            let handle = libc::dlopen(cname.as_ptr(), libc::RTLD_LAZY | libc::RTLD_LOCAL);
            if !handle.is_null() {
                return handle;
            }
        }
    }
    std::ptr::null_mut()
}

unsafe fn load_sym<T>(handle: *mut c_void, name: &str) -> Option<T> {
    let cname = CString::new(name).ok()?;
    let ptr = libc::dlsym(handle, cname.as_ptr());
    if ptr.is_null() {
        return None;
    }
    Some(std::mem::transmute_copy::<*mut c_void, T>(&ptr))
}

fn get_api() -> Option<&'static LayerShellApi> {
    LAYER_SHELL_API
        .get_or_init(|| unsafe {
            let handle = open_layer_shell_lib();
            if handle.is_null() {
                return None;
            }
            Some(LayerShellApi {
                init: load_sym::<InitFn>(handle, "gtk_layer_init_for_window")?,
                set_layer: load_sym::<SetLayerFn>(handle, "gtk_layer_set_layer")?,
                set_anchor: load_sym::<SetAnchorFn>(handle, "gtk_layer_set_anchor")?,
                set_margin: load_sym::<SetMarginFn>(handle, "gtk_layer_set_margin")?,
                set_exclusive_zone: load_sym::<SetExclusiveZoneFn>(
                    handle,
                    "gtk_layer_set_exclusive_zone",
                )?,
                set_keyboard_mode: load_sym::<SetKeyboardModeFn>(
                    handle,
                    "gtk_layer_set_keyboard_mode",
                )?,
                set_namespace: load_sym::<SetNamespaceFn>(handle, "gtk_layer_set_namespace"),
            })
        })
        .as_ref()
}

/// Applies corner anchors & margins to an already initialized layer-shell window.
pub fn update_hud_layer_position(
    gtk_win: &gtk::ApplicationWindow,
    position: &str,
    margin_x: i32,
    margin_y: i32,
) -> bool {
    let Some(api) = get_api() else {
        return false;
    };
    unsafe {
        let win_ptr = gtk_win.as_ptr() as *mut c_void;
        let is_top = !position.starts_with("bottom");
        let is_left = !position.ends_with("right");

        (api.set_anchor)(win_ptr, GTK_LAYER_SHELL_EDGE_TOP, if is_top { 1 } else { 0 });
        (api.set_anchor)(
            win_ptr,
            GTK_LAYER_SHELL_EDGE_BOTTOM,
            if is_top { 0 } else { 1 },
        );
        (api.set_anchor)(
            win_ptr,
            GTK_LAYER_SHELL_EDGE_LEFT,
            if is_left { 1 } else { 0 },
        );
        (api.set_anchor)(
            win_ptr,
            GTK_LAYER_SHELL_EDGE_RIGHT,
            if is_left { 0 } else { 1 },
        );

        (api.set_margin)(win_ptr, GTK_LAYER_SHELL_EDGE_TOP, margin_y.max(0));
        (api.set_margin)(win_ptr, GTK_LAYER_SHELL_EDGE_BOTTOM, margin_y.max(0));
        (api.set_margin)(win_ptr, GTK_LAYER_SHELL_EDGE_LEFT, margin_x.max(0));
        (api.set_margin)(win_ptr, GTK_LAYER_SHELL_EDGE_RIGHT, margin_x.max(0));
        true
    }
}

/// Converts a GTK window (before it is realized/shown) into a true Wayland wlr-layer-shell
/// OVERLAY anchored to the chosen corner so it stays pinned EVEN OVER fullscreen (SUPER+F) games.
pub fn configure_hud_as_overlay(
    gtk_win: &gtk::ApplicationWindow,
    position: &str,
    margin_x: i32,
    margin_y: i32,
) -> bool {
    let Some(api) = get_api() else {
        return false;
    };
    unsafe {
        let win_ptr = gtk_win.as_ptr() as *mut c_void;
        (api.init)(win_ptr);
        (api.set_layer)(win_ptr, GTK_LAYER_SHELL_LAYER_OVERLAY);
        update_hud_layer_position(gtk_win, position, margin_x, margin_y);
        (api.set_exclusive_zone)(win_ptr, -1);
        (api.set_keyboard_mode)(win_ptr, GTK_LAYER_SHELL_KEYBOARD_MODE_NONE);
        if let (Some(ns_fn), Ok(ns)) = (api.set_namespace, CString::new("thunderobot-hud")) {
            ns_fn(win_ptr, ns.as_ptr());
        }
        true
    }
}
