use glib::object::ObjectType;
use std::ffi::{c_char, c_int, c_void, CString};

const GTK_LAYER_SHELL_LAYER_OVERLAY: c_int = 3;
const GTK_LAYER_SHELL_EDGE_LEFT: c_int = 0;
const GTK_LAYER_SHELL_EDGE_TOP: c_int = 2;
const GTK_LAYER_SHELL_KEYBOARD_MODE_NONE: c_int = 0;

type InitFn = unsafe extern "C" fn(*mut c_void);
type SetLayerFn = unsafe extern "C" fn(*mut c_void, c_int);
type SetAnchorFn = unsafe extern "C" fn(*mut c_void, c_int, c_int);
type SetMarginFn = unsafe extern "C" fn(*mut c_void, c_int, c_int);
type SetExclusiveZoneFn = unsafe extern "C" fn(*mut c_void, c_int);
type SetKeyboardModeFn = unsafe extern "C" fn(*mut c_void, c_int);
type SetNamespaceFn = unsafe extern "C" fn(*mut c_void, *const c_char);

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

/// Converts a GTK window (before it is realized/shown) into a true Wayland wlr-layer-shell
/// OVERLAY anchored to TOP+LEFT so it stays pinned in the top-left corner EVEN OVER
/// fullscreen (SUPER+F) games in Hyprland.
pub fn configure_hud_as_overlay(gtk_win: &gtk::ApplicationWindow) -> bool {
    unsafe {
        let handle = open_layer_shell_lib();
        if handle.is_null() {
            return false;
        }

        let Some(init_fn) = load_sym::<InitFn>(handle, "gtk_layer_init_for_window") else {
            return false;
        };
        let Some(set_layer) = load_sym::<SetLayerFn>(handle, "gtk_layer_set_layer") else {
            return false;
        };
        let Some(set_anchor) = load_sym::<SetAnchorFn>(handle, "gtk_layer_set_anchor") else {
            return false;
        };
        let Some(set_margin) = load_sym::<SetMarginFn>(handle, "gtk_layer_set_margin") else {
            return false;
        };
        let Some(set_zone) =
            load_sym::<SetExclusiveZoneFn>(handle, "gtk_layer_set_exclusive_zone")
        else {
            return false;
        };
        let Some(set_kb) =
            load_sym::<SetKeyboardModeFn>(handle, "gtk_layer_set_keyboard_mode")
        else {
            return false;
        };
        let set_ns = load_sym::<SetNamespaceFn>(handle, "gtk_layer_set_namespace");

        let win_ptr = gtk_win.as_ptr() as *mut c_void;
        init_fn(win_ptr);
        set_layer(win_ptr, GTK_LAYER_SHELL_LAYER_OVERLAY);
        set_anchor(win_ptr, GTK_LAYER_SHELL_EDGE_TOP, 1);
        set_anchor(win_ptr, GTK_LAYER_SHELL_EDGE_LEFT, 1);
        set_margin(win_ptr, GTK_LAYER_SHELL_EDGE_TOP, 14);
        set_margin(win_ptr, GTK_LAYER_SHELL_EDGE_LEFT, 14);
        set_zone(win_ptr, -1);
        set_kb(win_ptr, GTK_LAYER_SHELL_KEYBOARD_MODE_NONE);
        if let (Some(ns_fn), Ok(ns)) = (set_ns, CString::new("thunderobot-hud")) {
            ns_fn(win_ptr, ns.as_ptr());
        }
        true
    }
}
