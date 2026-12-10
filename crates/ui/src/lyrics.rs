use super::{text_selected, Ui};
use lazytune_model::{active_lyric, PlayerCommand};
use leptos::leptos_dom::helpers::{
    request_animation_frame_with_handle, AnimationFrameRequestHandle,
};
use leptos::{html, prelude::*};
use wasm_bindgen::JsCast;
use web_sys::{HtmlElement, MediaQueryList, Performance};

#[derive(Clone, Copy)]
struct LyricGlide {
    from: f64,
    target: f64,
    velocity: f64,
    started: f64,
}

impl LyricGlide {
    fn sample(self, now: f64) -> (f64, f64) {
        // Critical damping carries momentum into the next line without oscillation.
        const DAMPING: f64 = 0.012;
        let elapsed = (now - self.started).max(0.0);
        let offset = self.from - self.target;
        let slope = self.velocity + DAMPING * offset;
        let decay = (-DAMPING * elapsed).exp();
        (
            self.target + (offset + slope * elapsed) * decay,
            (self.velocity - DAMPING * slope * elapsed) * decay,
        )
    }
}

#[derive(Default)]
struct LyricFollow {
    frame: Option<AnimationFrameRequestHandle>,
    glide: Option<LyricGlide>,
}

impl LyricFollow {
    fn cancel_frame(&mut self) {
        if let Some(frame) = self.frame.take() {
            frame.cancel();
        }
    }

    fn stop(&mut self) {
        self.cancel_frame();
        self.glide = None;
    }

    fn animate(
        follow: StoredValue<Self>,
        list: HtmlElement,
        clock: Performance,
        reduced_motion: Option<MediaQueryList>,
    ) {
        let frame = request_animation_frame_with_handle(move || {
            let Some(glide) = follow.try_with_value(|state| state.glide).flatten() else {
                return;
            };
            let now = clock.now();
            let (position, velocity) = glide.sample(now);
            if ((position - glide.target).abs() < 0.6 && velocity.abs() < 0.008)
                || now - glide.started > 800.0
                || reduced_motion.as_ref().is_some_and(MediaQueryList::matches)
            {
                list.scroll_to_with_x_and_y(0.0, glide.target);
                follow.try_update_value(Self::stop);
            } else {
                list.scroll_to_with_x_and_y(0.0, position);
                Self::animate(follow, list, clock, reduced_motion);
            }
        })
        .ok();
        follow.try_update_value(|state| state.frame = frame);
    }
}

#[component]
pub(super) fn LyricsBlock(ui: Ui) -> impl IntoView {
    let list = NodeRef::<html::Div>::new();
    let follow = StoredValue::new(LyricFollow::default());
    let active = Memo::new(move |_| {
        ui.lyrics.with(|lyrics| {
            active_lyric(
                &lyrics.lines,
                ui.playback.with(|p| p.position) - ui.settings.with(|s| s.plugins.lyrics_offset),
            )
        })
    });
    on_cleanup(move || {
        follow.try_update_value(LyricFollow::stop);
    });
    Effect::new(move |previous: Option<Option<usize>>| {
        ui.lyrics.track();
        let index = active.get();
        let (Some(index), Some(container)) = (index, list.get()) else {
            follow.update_value(LyricFollow::stop);
            return index;
        };
        follow.update_value(LyricFollow::cancel_frame);
        let adjacent = previous
            .flatten()
            .is_some_and(|old| old.abs_diff(index) == 1);
        let frame = request_animation_frame_with_handle(move || {
            let Some(line) = container
                .query_selector(&format!("#lyric-{index}"))
                .ok()
                .flatten()
                .and_then(|line| line.dyn_into::<HtmlElement>().ok())
            else {
                follow.try_update_value(LyricFollow::stop);
                return;
            };
            let height = container.client_height();
            let target = (f64::from(line.offset_top())
                + f64::from(line.offset_height() - height) / 2.0)
                .clamp(0.0, f64::from((container.scroll_height() - height).max(0)));
            let window = web_sys::window();
            let reduced = window.as_ref().and_then(|w| {
                w.match_media("(prefers-reduced-motion: reduce)")
                    .ok()
                    .flatten()
            });
            let clock = window.and_then(|w| w.performance());
            if let Some(clock) =
                clock.filter(|_| adjacent && !reduced.as_ref().is_some_and(MediaQueryList::matches))
            {
                let now = clock.now();
                follow.update_value(|state| {
                    state.glide = Some(LyricGlide {
                        from: f64::from(container.scroll_top()),
                        target,
                        velocity: state.glide.map_or(0.0, |glide| glide.sample(now).1),
                        started: now,
                    });
                });
                LyricFollow::animate(follow, container.into(), clock, reduced);
            } else {
                container.scroll_to_with_x_and_y(0.0, target);
                follow.try_update_value(LyricFollow::stop);
            }
        })
        .ok();
        follow.update_value(|state| state.frame = frame);
        Some(index)
    });
    let stop_following = move || {
        follow.try_update_value(LyricFollow::stop);
    };
    view! {
        <section class="player-block lyrics">
            <div class="section-heading">
                <h2>"Lyrics"</h2>
                <button class="text-button" on:click=move|_|{
                    ui.lyric_id.set(String::new());
                    ui.load_lyrics();
                }>"Refresh"</button>
            </div>
            <div class="lyric-lines" node_ref=list tabindex="0" aria-label="Lyrics"
                on:wheel=move|_|stop_following()
                on:pointerdown=move|_|stop_following()
                on:keydown=move|e:web_sys::KeyboardEvent|{
                    if matches!(e.key().as_str(), "ArrowUp"|"ArrowDown"|"PageUp"|"PageDown"|"Home"|"End"|" ") {
                        stop_following();
                    }
                }
            >{move||{
                let lyrics=ui.lyrics.get();
                if lyrics.lines.is_empty() {
                    if lyrics.plain.trim().is_empty() {
                        view!{<p class="lyric-empty">{if lyrics.source.is_empty(){"No lyrics available.".into()}else{lyrics.source}}</p>}.into_any()
                    } else {
                        view!{<p class="plain-lyrics">{lyrics.plain}</p>}.into_any()
                    }
                } else {
                    lyrics.lines.into_iter().enumerate().map(|(i,line)|view!{
                        <button id=format!("lyric-{i}")
                            class:active=move||active.get()==Some(i)
                            class:near=move||active.get().is_some_and(|a|a.abs_diff(i)==1)
                            class:past=move||active.get().is_some_and(|a|i<a)
                            aria-current=move||if active.get()==Some(i){"true"}else{"false"}
                            on:click=move|e|{
                                if !text_selected(&e) {
                                    ui.command(PlayerCommand::Seek{
                                        position:(line.time+ui.settings.with_untracked(|s|s.plugins.lyrics_offset)).max(0.0),
                                        track_id:ui.track.with_untracked(|t|t.id.clone()),
                                    })
                                }
                            }
                        ><span>{line.text}</span></button>
                    }).collect_view().into_any()
                }
            }}</div>
        </section>
    }
}
