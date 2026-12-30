














use std::time::Duration;

use libobs_bootstrapper::{
    ObsBootstrapper, ObsBootstrapperOptions, ObsBootstrapperResult,
    status_handler::ObsBootstrapConsoleHandler,
};
use libobs_simple::{
    output::simple::ObsContextSimpleExt,
    sources::{ObsSourceBuilder, windows::GameCaptureSourceBuilder},
};
use libobs_wrapper::{
    context::ObsContext,
    data::output::ObsOutputTrait,
    utils::{ObsPath, StartupInfo},
};




fn find_league_window() -> Option<(isize, String, String, String)> {
    use std::ffi::c_void;
    use std::sync::Mutex;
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
        fn OpenProcess(dwDesiredAccess: DWORD, bInheritHandle: BOOL, dwProcessId: DWORD) -> *mut c_void;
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
        let slot = &*(lparam as *const Mutex<Option<(isize, String, String)>>);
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

    let result: Mutex<Option<(isize, String, String)>> = Mutex::new(None);
    let ptr = &result as *const Mutex<Option<(isize, String, String)>> as LPARAM;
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

fn run_probe(seconds: u64, out_file: &str) -> anyhow::Result<()> {
    println!("[obs_probe] creating OBS context...");
    let mut context = ObsContext::new(StartupInfo::default())?;

    let mut scene = context.scene("MAIN", Some(0))?;



    let Some((hwnd, title, class, exe)) = find_league_window() else {
        anyhow::bail!(
            "No League of Legends window found. Start the game and run again. \
             Note: another OBS instance or this app capturing the same game blocks the hook."
        );
    };
    println!(
        "[obs_probe] league window: hwnd={hwnd:#x} title={title:?} class={class:?} exe={exe:?}"
    );

    let win_class = if class.is_empty() { title.clone() } else { class };
    let obs_id = format!("{title}:{win_class}:{exe}");

    let game_capture = context
        .source_builder::<GameCaptureSourceBuilder, _>("Game")?
        .set_window_raw(obs_id)
        .set_capture_audio(true)?
        .add_to_scene(&mut scene)?;
    let _ = game_capture;

    println!("[obs_probe] creating output: {out_file}");
    let mut output = context
        .simple_output_builder("probe-output", ObsPath::new(out_file))
        .video_bitrate(24000)
        .audio_bitrate(192)

        .hardware_encoder(
            libobs_simple::output::simple::HardwareCodec::H264,
            libobs_simple::output::simple::HardwarePreset::Balanced,
        )
        .build()?;

    println!("[obs_probe] recording for {seconds}s...");
    output.start()?;
    std::thread::sleep(Duration::from_secs(seconds));
    output.stop()?;


    std::thread::sleep(Duration::from_secs(1));

    let meta = std::fs::metadata(out_file)?;
    println!(
        "[obs_probe] done. {out_file}: {} bytes ({:.1} MiB)",
        meta.len(),
        meta.len() as f64 / 1024.0 / 1024.0
    );
    if meta.len() < 1_000_000 {
        anyhow::bail!(
            "Output file is suspiciously small; capture may have failed (no hook / no HW encoder)."
        );
    }

    Ok(())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    env_logger::init();
    let mut args = std::env::args().skip(1);
    let seconds: u64 = args
        .next()
        .map(|s| s.parse().unwrap_or(10))
        .unwrap_or(10);
    let out_file = args.next().unwrap_or_else(|| "obs_probe.mp4".to_string());

    println!("[obs_probe] bootstrapping OBS binaries...");
    let result = ObsBootstrapper::bootstrap_with_handler(
        &ObsBootstrapperOptions::default(),
        Box::new(ObsBootstrapConsoleHandler::default()),
    )
    .await?;
    if matches!(result, ObsBootstrapperResult::Restart) {
        println!("[obs_probe] OBS installed, restart required to load new dll");
        println!("[obs_probe] run this again to continue the probe");
        return Ok(());
    }



    let (tx, rx) = std::sync::mpsc::channel();
    let out_owned = out_file.clone();
    std::thread::spawn(move || {
        let res = run_probe(seconds, &out_owned);
        let _ = tx.send(res);
    });
    match rx.recv()? {
        Ok(()) => println!("[obs_probe] OK"),
        Err(e) => {
            eprintln!("[obs_probe] ERROR: {e:#}");
            std::process::exit(1);
        }
    }

    Ok(())
}
