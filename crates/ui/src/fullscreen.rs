use super::{call, Cover, Ui};
use crate::lyrics::LyricsBlock;
use leptos::leptos_dom::helpers::TimeoutHandle;
use leptos::prelude::*;
use serde_json::json;
use std::time::Duration;
use wasm_bindgen::JsCast;
use wasm_bindgen_futures::spawn_local;

#[derive(Clone, Copy)]
pub(super) struct Fullscreen {
    pub active: RwSignal<bool>,
    pub changing: RwSignal<bool>,
    pub controls_visible: RwSignal<bool>,
    hide_controls: StoredValue<Option<TimeoutHandle>>,
    windowed_scroll: StoredValue<i32>,
}

impl Fullscreen {
    pub fn new() -> Self {
        Self {
            active: RwSignal::new(false),
            changing: RwSignal::new(false),
            controls_visible: RwSignal::new(false),
            hide_controls: StoredValue::new(None),
            windowed_scroll: StoredValue::new(0),
        }
    }

    pub fn reveal(self) {
        if !self.active.get_untracked() {
            return;
        }
        self.controls_visible.set(true);
        self.hide_controls.update_value(|timer| {
            if let Some(timer) = timer.take() {
                timer.clear();
            }
            *timer = set_timeout_with_handle(
                move || {
                    self.controls_visible.try_set(false);
                },
                Duration::from_millis(2500),
            )
            .ok();
        });
    }

    pub fn set(self, ui: Ui, active: bool) {
        if self.changing.get_untracked()
            || self.active.get_untracked() == active
            || (active
                && (!ui.settings.with_untracked(|s| s.show_fullscreen_button)
                    || ui.track.with_untracked(|t| t.id.is_empty())
                    || ui.route.get_untracked() == "signin"))
        {
            return;
        }
        self.changing.set(true);
        if active {
            self.windowed_scroll
                .set_value(element("content").map_or(0, |content| content.scroll_top()));
        }
        spawn_local(async move {
            let result = async {
                if active && ui.route.get_untracked() == "video" {
                    call::<()>("show_player", json!({"mode":"audio","bounds":null})).await?;
                }
                let action = if active {
                    "enter_fullscreen"
                } else {
                    "exit_fullscreen"
                };
                call::<()>("window_action", json!({"action": action})).await
            }
            .await;
            ui.surface_bounds.set(None);
            match result {
                Ok(()) => self.apply(ui, active),
                Err(error) => ui.notice.set(error),
            }
            self.changing.set(false);
        });
    }

    pub fn apply(self, ui: Ui, active: bool) {
        if self.active.get_untracked() == active {
            return;
        }
        self.active.set(active);
        ui.surface_bounds.set(None);
        if active {
            self.reveal();
            ui.load_lyrics();
        } else {
            self.hide_controls.update_value(|timer| {
                if let Some(timer) = timer.take() {
                    timer.clear();
                }
            });
            self.controls_visible.set(false);
        }
        request_animation_frame(move || {
            if self.active.try_get_untracked() != Some(active) {
                return;
            }
            if active {
                if let Some(content) = element("content") {
                    content.set_scroll_top(0);
                    let _ = content.focus();
                }
            } else {
                if let Some(button) = element("fullscreen-trigger") {
                    let _ = button.focus();
                }
                if let Some(content) = element("content") {
                    content.set_scroll_top(self.windowed_scroll.get_value());
                }
            }
        });
    }
}

fn element(id: &str) -> Option<web_sys::HtmlElement> {
    web_sys::window()?
        .document()?
        .get_element_by_id(id)?
        .dyn_into()
        .ok()
}

#[component]
pub(super) fn FullscreenStage(ui: Ui) -> impl IntoView {
    let synced = Memo::new(move |_| {
        ui.track_is_presented()
            && ui.settings.with(|s| s.plugins.lyrics)
            && ui.lyrics.with(|lyrics| {
                lyrics
                    .as_ref()
                    .is_some_and(|lyrics| !lyrics.lines.is_empty())
            })
    });
    let paired = Memo::new(move |previous: Option<&bool>| {
        if ui.settings.with(|s| s.plugins.lyrics)
            && (!ui.track_is_presented() || ui.lyrics.with(Option::is_none))
        {
            previous.copied().unwrap_or(false)
        } else {
            synced.get()
        }
    });
    view! {
        <section class="fullscreen-stage" class:cover-only=move||!paired.get() aria-label="Fullscreen Now Playing">
            <div class="fullscreen-track">
                {move||view!{<Cover url=ui.presented_track.with(|t|t.artwork.clone()) large=true eager=true/>}}
                <div class="fullscreen-track-info">
                    <h1>{move||ui.presented_track.with(|t|if t.title.is_empty() {"Nothing playing".into()}else{t.title.clone()})}</h1>
                    <p>{move||ui.presented_track.with(|t|t.artist.clone())}</p>
                </div>
            </div>
            <Show when=move||synced.get()><LyricsBlock ui/></Show>
        </section>
    }
}
