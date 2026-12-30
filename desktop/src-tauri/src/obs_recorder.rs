


















use std::sync::Mutex;
use std::time::Duration;

use libobs_simple::output::simple::ObsContextSimpleExt;
use libobs_simple::sources::{
    ObsSourceBuilder,
    windows::{GameCaptureSourceBuilder, ObsHookRate},
};
use libobs_wrapper::{
    context::ObsContext,
    data::{ImmutableObsData, ObsData, ObsDataSetters},
    data::output::ObsOutputTrait,
    runtime::ObsRuntime,
    scenes::{ObsSceneRef, SceneItemExtSceneTrait},
    sources::ObsSourceRef,
    utils::{ObsPath, StartupInfo},
};


#[derive(Clone, Copy, PartialEq, Eq)]
pub enum ObsAudioMode {

    Game,

    System,

    GameDiscord,
}


pub struct ObsRecordingConfig {

    pub output_path: String,

    pub fps: u32,



    pub limit_capture: bool,

    pub height: u32,

    pub video_bitrate: u32,

    pub audio_bitrate: u32,

    pub audio_mode: ObsAudioMode,

    pub audio_output_device: Option<String>,

    pub capture_window_id: Option<String>,
}


struct ActiveRec {
    _context: ObsContext,
    _scene: ObsSceneRef,
    output: libobs_wrapper::data::output::ObsOutputRef,
    fps: u32,
}





struct PreparedRec {
    _context: ObsContext,
    _scene: ObsSceneRef,
    output: libobs_wrapper::data::output::ObsOutputRef,
    fps: u32,
}

static ACTIVE: Mutex<Option<ActiveRec>> = Mutex::new(None);
static PREPARED: Mutex<Option<PreparedRec>> = Mutex::new(None);
static OBS_READY: Mutex<bool> = Mutex::new(false);




fn find_league_window() -> Option<(isize, String, String, String)> {
    use std::ffi::c_void;
    use std::sync::Mutex as StdMutex;
    type HWND = *mut c_void;
    type BOOL = i32;
    type DWORD = u32;
    type LPARAM = isize;
    type WNDENUMPROC = Option<unsafe extern "system" fn(HWND, LPARAM) -> BOOL>;

    extern "system" {
        fn EnumWindows(lpEnumFunc: WNDENUMPROC, lParam: LPARAM) -> BOOL;
        fn GetWindowTextW(hWnd: HWND, lpString: *mut u16, nMaxCount: i32) -> i32;
        fn GetClassNameW(hWnd: HWND, lpString: *mut u16, nMaxCount: i32) -> i32;
        fn IsWindowVisible(hWnd: HWND) -> BOOL;
        fn GetWindowThreadProcessId(hWnd: HWND, lpdwProcessId: *mut DWORD) -> DWORD;
        fn OpenProcess(dwDesiredAccess: DWORD, bInheritHandle: BOOL, dwProcessId: DWORD)
            -> *mut c_void;
        fn QueryFullProcessImageNameW(
            hProcess: *mut c_void,
            dwFlags: DWORD,
            lpExeName: *mut u16,
            lpdwSize: *mut DWORD,
        ) -> BOOL;
        fn CloseHandle(hObject: *mut c_void) -> BOOL;
    }
    const PROCESS_QUERY_LIMITED_INFORMATION: DWORD = 0x1000;

    unsafe extern "system" fn callback(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let slot = &*(lparam as *const StdMutex<Option<(isize, String, String)>>);
        let mut buf = [0u16; 512];
        let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), 512);
        if len > 0 && IsWindowVisible(hwnd) != 0 {
            let title = String::from_utf16_lossy(&buf[..len as usize]);
            if title.contains("League of Legends (TM) Client") {
                let mut class = [0u16; 256];
                let clen = GetClassNameW(hwnd, class.as_mut_ptr(), 256);
                let class = if clen > 0 {
                    String::from_utf16_lossy(&class[..clen as usize])
                } else {
                    String::new()
                };
                if let Ok(mut g) = slot.lock() {
                    *g = Some((hwnd as isize, title, class));
                }
                return 0;
            }
        }
        1
    }

    let result: StdMutex<Option<(isize, String, String)>> = StdMutex::new(None);
    let ptr = &result as *const StdMutex<Option<(isize, String, String)>> as LPARAM;
    unsafe {
        let _ = EnumWindows(Some(callback), ptr);
    }
    let (hwnd, title, class) = result.lock().ok()?.take()?;

    let mut pid: u32 = 0;
    unsafe {
        let _ = GetWindowThreadProcessId(hwnd as HWND, &mut pid);
    }
    let exe = unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            "League of Legends.exe".to_string()
        } else {
            let mut buf = [0u16; 1024];
            let mut size = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut size);
            CloseHandle(handle);
            if ok != 0 {
                String::from_utf16_lossy(&buf[..size as usize])
            } else {
                "League of Legends.exe".to_string()
            }
        }
    };

    Some((hwnd, title, class, exe))
}




fn window_id_by_process(process_name: &str) -> Option<String> {
    use std::ffi::c_void;
    use std::sync::Mutex as StdMutex;
    type HWND = *mut c_void;
    type BOOL = i32;
    type DWORD = u32;
    type LPARAM = isize;
    type WNDENUMPROC = Option<unsafe extern "system" fn(HWND, LPARAM) -> BOOL>;

    extern "system" {
        fn EnumWindows(lpEnumFunc: WNDENUMPROC, lParam: LPARAM) -> BOOL;
        fn GetWindowTextW(hWnd: HWND, lpString: *mut u16, nMaxCount: i32) -> i32;
        fn GetClassNameW(hWnd: HWND, lpString: *mut u16, nMaxCount: i32) -> i32;
        fn IsWindowVisible(hWnd: HWND) -> BOOL;
        fn GetWindowThreadProcessId(hWnd: HWND, lpdwProcessId: *mut DWORD) -> DWORD;
        fn OpenProcess(dwDesiredAccess: DWORD, bInheritHandle: BOOL, dwProcessId: DWORD)
            -> *mut c_void;
        fn QueryFullProcessImageNameW(
            hProcess: *mut c_void,
            dwFlags: DWORD,
            lpExeName: *mut u16,
            lpdwSize: *mut DWORD,
        ) -> BOOL;
        fn CloseHandle(hObject: *mut c_void) -> BOOL;
    }
    const PROCESS_QUERY_LIMITED_INFORMATION: DWORD = 0x1000;

    struct Found {
        title: String,
        class: String,
        exe: String,
    }

    unsafe extern "system" fn callback(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let pair = &*(lparam as *const (StdMutex<Option<Found>>, String));
        let slot = &pair.0;
        let needle = &pair.1;
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        let mut buf = [0u16; 512];
        let len = GetWindowTextW(hwnd, buf.as_mut_ptr(), 512);
        if len <= 0 {
            return 1;
        }
        let title = String::from_utf16_lossy(&buf[..len as usize]);
        let mut pid: u32 = 0;
        let _ = GetWindowThreadProcessId(hwnd, &mut pid);
        let exe = {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if handle.is_null() {
                String::new()
            } else {
                let mut ebuf = [0u16; 1024];
                let mut size = ebuf.len() as u32;
                let ok = QueryFullProcessImageNameW(handle, 0, ebuf.as_mut_ptr(), &mut size);
                CloseHandle(handle);
                if ok != 0 {
                    String::from_utf16_lossy(&ebuf[..size as usize])
                } else {
                    String::new()
                }
            }
        };

        let basename = std::path::Path::new(&exe)
            .file_name()
            .map(|s| s.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if basename == needle.to_lowercase() {
            let mut class = [0u16; 256];
            let clen = GetClassNameW(hwnd, class.as_mut_ptr(), 256);
            let class = if clen > 0 {
                String::from_utf16_lossy(&class[..clen as usize])
            } else {
                String::new()
            };
            if let Ok(mut g) = slot.lock() {
                *g = Some(Found { title, class, exe });
            }
            return 0;
        }
        1
    }

    let tuple = (StdMutex::new(None), process_name.to_string());
    let ptr = &tuple as *const (StdMutex<Option<Found>>, String) as LPARAM;
    unsafe {
        let _ = EnumWindows(Some(callback), ptr);
    }
    let found: Found = tuple.0.lock().ok()?.take()?;
    let win_class = if found.class.is_empty() { found.title.clone() } else { found.class };
    Some(format!("{}:{}:{}", found.title, win_class, found.exe))
}


pub fn discord_window_id() -> Option<String> {
    window_id_by_process("Discord.exe")
}


pub fn league_window_id() -> Option<String> {
    let (_hwnd, title, class, exe) = find_league_window()?;
    let win_class = if class.is_empty() { title.clone() } else { class };
    Some(format!("{title}:{win_class}:{exe}"))
}


#[allow(dead_code)]
pub fn league_window_present() -> bool {
    find_league_window().is_some()
}

fn make_video_info(fps: u32, height: u32) -> libobs_wrapper::data::video::ObsVideoInfo {
    let mut b = libobs_wrapper::data::video::ObsVideoInfoBuilder::new();
    b = b.fps_num(fps).fps_den(1);
    if height > 0 {




        let width = (height as u64 * 16 / 9) as u32;
        b = b.output_width(width).output_height(height);
    }
    b.build()
}







pub fn prepare(config: ObsRecordingConfig) -> Result<(), String> {
    if ACTIVE.lock().map_err(|e| e.to_string())?.is_some() {
        return Err("Already recording via OBS".into());
    }
    if PREPARED.lock().map_err(|e| e.to_string())?.is_some() {
        return Err("OBS already prepared".into());
    }

    let Some(window_id) = config.capture_window_id.clone().or_else(league_window_id) else {
        return Err("League of Legends window not found for OBS capture".into());
    };

    let video_info = make_video_info(config.fps, config.height);
    let startup = StartupInfo::new().set_video_info(video_info);
    let mut context = ObsContext::new(startup).map_err(|e| format!("OBS context init: {e}"))?;
    let runtime: ObsRuntime = context.runtime().clone();

    let mut scene = context.scene("MAIN", Some(0)).map_err(|e| format!("OBS scene: {e}"))?;


    let capture_game_audio =
        matches!(config.audio_mode, ObsAudioMode::Game) || matches!(config.audio_mode, ObsAudioMode::GameDiscord);
    let game_builder = context
        .source_builder::<GameCaptureSourceBuilder, _>("Game")
        .map_err(|e| format!("OBS game capture source: {e}"))?
        .set_window_raw(window_id)




        .set_limit_framerate(config.limit_capture)



        .set_capture_cursor(true)



        .set_hook_rate(ObsHookRate::Normal);
    let game_builder = if capture_game_audio {
        game_builder
            .set_capture_audio(true)
            .map_err(|e| format!("OBS game capture audio: {e}"))?
    } else {
        game_builder
    };
    game_builder
        .add_to_scene(&mut scene)
        .map_err(|e| format!("OBS add game source to scene: {e}"))?;





    match config.audio_mode {
        ObsAudioMode::System => {
            let device = config.audio_output_device.unwrap_or_default();
            add_wasapi_source(
                &context,
                &mut scene,
                &runtime,
                "wasapi_output_capture",
                "Desktop Audio",
                "device_id",
                &device,
            )?;
        }
        ObsAudioMode::GameDiscord => {
            if let Some(discord_id) = discord_window_id() {
                add_wasapi_source(
                    &context,
                    &mut scene,
                    &runtime,
                    "wasapi_process_output_capture",
                    "Discord Audio",
                    "window",
                    &discord_id,
                )?;
            }
        }
        ObsAudioMode::Game => {}
    }

    let output = context
        .simple_output_builder("rift-output", ObsPath::new(&config.output_path))
        .video_bitrate(config.video_bitrate)
        .audio_bitrate(config.audio_bitrate)
        .hardware_encoder(
            libobs_simple::output::simple::HardwareCodec::H264,
            libobs_simple::output::simple::HardwarePreset::Speed,
        )
        .build()
        .map_err(|e| format!("OBS output setup: {e}"))?;

    {
        let mut guard = PREPARED.lock().map_err(|e| e.to_string())?;
        *guard = Some(PreparedRec {
            _context: context,
            _scene: scene,
            output,
            fps: config.fps,
        });
    }
    Ok(())
}



pub fn begin() -> Result<(), String> {
    let prepared = {
        let mut guard = PREPARED.lock().map_err(|e| e.to_string())?;
        guard.take()
    };
    let Some(rec) = prepared else {
        return Err("OBS not prepared".into());
    };

    if let Err(e) = rec.output.start() {
        drop(rec.output);
        drop(rec._scene);
        drop(rec._context);
        return Err(format!("OBS output start: {e}"));
    }

    {
        let mut guard = ACTIVE.lock().map_err(|e| e.to_string())?;
        *guard = Some(ActiveRec {
            _context: rec._context,
            _scene: rec._scene,
            output: rec.output,
            fps: rec.fps,
        });
    }
    Ok(())
}


pub fn discard_prepared() {
    if let Ok(mut guard) = PREPARED.lock() {
        if let Some(rec) = guard.take() {
            drop(rec.output);
            drop(rec._scene);
            drop(rec._context);
        }
    }
}



fn add_wasapi_source(
    context: &ObsContext,
    scene: &mut ObsSceneRef,
    runtime: &ObsRuntime,
    source_id: &str,
    name: &str,
    prop_key: &str,
    prop_value: &str,
) -> Result<(), String> {
    let mut settings: ObsData = context.data().map_err(|e| format!("OBS data: {e}"))?;
    settings
        .set_string(prop_key, prop_value)
        .map_err(|e| format!("OBS set {prop_key}: {e}"))?;
    let settings: ImmutableObsData = settings.into_immutable();
    let source = ObsSourceRef::new(source_id, name, Some(settings), None, runtime.clone())
        .map_err(|e| format!("OBS create {name}: {e}"))?;
    scene
        .add_source(source)
        .map_err(|e| format!("OBS add {name} to scene: {e}"))?;
    Ok(())
}




pub fn stop() -> Result<f64, String> {
    let active = ACTIVE.lock().map_err(|e| e.to_string())?.take();
    match active {
        Some(mut rec) => {
            rec.output.stop().map_err(|e| format!("OBS output stop: {e}"))?;

            std::thread::sleep(Duration::from_millis(800));



            use libobs_wrapper::data::object::ObsObjectTrait;
            let total_frames = unsafe {
                libobs::obs_output_get_total_frames(rec.output.as_ptr().get_ptr())
            };
            let duration = if rec.fps > 0 && total_frames > 0 {
                (total_frames as f64) / (rec.fps as f64)
            } else {
                0.0
            };


            drop(rec.output);
            drop(rec._scene);
            drop(rec._context);
            Ok(duration)
        }
        None => Err("No active OBS recording".into()),
    }
}


#[allow(dead_code)]
pub fn is_active() -> bool {
    ACTIVE.lock().map(|g| g.is_some()).unwrap_or(false)
}










pub async fn ensure_obs() -> Result<bool, String> {
    {
        let ready = OBS_READY.lock().map_err(|e| e.to_string())?;
        if *ready {
            return Ok(false);
        }
    }


    if let Some(obs_dll) = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|p| p.join("obs.dll")))
        .filter(|p| p.is_file())
    {
        let _ = obs_dll;
        log::info!("OBS runtime already bundled next to the exe; skipping download.");
        {
            let mut ready = OBS_READY.lock().map_err(|e| e.to_string())?;
            *ready = true;
        }
        return Ok(false);
    }

    let mut options = libobs_bootstrapper::ObsBootstrapperOptions::default();
    options = options.set_no_restart();
    let result = libobs_bootstrapper::ObsBootstrapper::bootstrap_with_handler(
        &options,
        Box::new(libobs_bootstrapper::status_handler::ObsBootstrapConsoleHandler::default()),
    )
    .await
    .map_err(|e| format!("OBS bootstrap error: {e}"))?;

    let needs_restart = matches!(
        result,
        libobs_bootstrapper::ObsBootstrapperResult::Restart
    );

    {
        let mut ready = OBS_READY.lock().map_err(|e| e.to_string())?;
        *ready = !needs_restart;
    }
    Ok(needs_restart)
}
