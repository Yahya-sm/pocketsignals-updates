// Strategy re-implementations. Names and ids come from the original app; the original logic lives in a
// closed native library, so each strategy is rebuilt from its name, description and settings keys.
// A strategy gets closed candles (oldest first) and returns null or { dir: 1|-1, strength, reason, expiry? }.
const I = require('./indicators');
const { roomAhead } = require('./levels'); // room to the nearest level ahead (filter for trend strategies)
const { five5 } = require('./five_bot');    // "5 on 5" exactly as in the Telegram bot (five_bot: true)
const { zoneSignal } = require('./zone'); // 13.12.2026: «Разворот от зоны»
const BP = require('./bot_ports');           // big candle, series, level touch, MA 2/5 as in the Telegram bot

// Text in three languages; the UI picks one.
const L = (ru, de, en) => ({ ru, de, en: en ?? de });

// id -> [display name, type]. type 'rev' = reversal (allowed against the trend), 'trend' = with the trend.
// Russian names are the original app's names.
const META = {
  n_zone: [L('Разворот от зоны (только демо)', 'Umkehr an der Zone (nur Demo)', 'Zone reversal (demo only)'), 'reversal'],
  n_sharp: [L('Глубокое падение/рост → отскок', 'Starker Fall/Anstieg → Rücksprung', 'Deep drop/rise → rebound'), 'rev'],
  n_ma25: [L('Пересечение MA 2 / 5', 'Kreuzung MA 2 / 5', 'MA 2 / 5 cross'), 'trend'],
  n_levelrev: [L('Разворот от уровня (пин-бар / V-разворот)', 'Umkehr am Level (Pinbar / V-Umkehr)', 'Reversal at a level (pin bar / V-turn)'), 'rev'],
  n_strongtrend: [L('Сильный тренд: вход в начале', 'Starker Trend: Einstieg am Anfang', 'Strong trend: entry at the start'), 'trend'],
  n_deeprev: [L('Разворот после глубокого падения (M15/M5/M1)', 'Umkehr nach tiefem Fall (M15/M5/M1)', 'Reversal after a deep fall (M15/M5/M1)'), 'rev'],
  n_stochenv: [L('Stoch + Envelopes', 'Stoch + Envelopes'), 'rev'],
  n_gemini: [L('✨ Gemini (по запросу)', '✨ Gemini (auf Anfrage)', '✨ Gemini (on request)'), 'ai'],
  n_setup: [L('🎯 Сканер сетапов (код)', '🎯 Setup-Scanner (Code)', '🎯 Setup scanner (code)'), 'ai'],
  n_claude: [L('🧠 Claude (по запросу)', '🧠 Claude (auf Anfrage)', '🧠 Claude (on request)'), 'ai'],
  n_adxonly: [L('Только ADX (эксперимент)', 'Nur ADX (Experiment)', 'ADX only (experiment)'), 'trend'],
  n_impulse: [L('Ранний импульс (живой)', 'Früher Impuls (live)', 'Early impulse (live)'), 'trend'],
  n_bbrsi: [L('Bollinger + RSI 2 (возврат к средней)', 'Bollinger + RSI 2 (Rückkehr zur Mitte)', 'Bollinger + RSI 2 (mean reversion)'), 'rev'],
  n_trendpull: [L('Откат по тренду', 'Rücklauf im Trend', 'Trend pullback'), 'trend'],
  n_trend15: [L('Тренд M5 + вход на S15', 'M5-Trend + Einstieg auf S15', 'M5 trend + entry on S15'), 'trend'],
  n_preclose: [L('🧪 Импульс: за 5 с до закрытия свечи', '🧪 Impuls: 5 s vor Kerzenschluss', '🧪 Impulse: 5 s before the candle closes'), 'trend'],
  n_fractal: [L('🧪 Пробой фрактала', '🧪 Fraktal-Ausbruch', '🧪 Fractal breakout'), 'trend'],
  n_market: [L('Рынок: цена пересекла скользящую', 'Markt: Preis kreuzt den gleitenden Durchschnitt', 'Market: price crosses the moving average'), 'trend'],
  n_run: [L('Серия свечей по тренду', 'Kerzenserie mit dem Trend', 'Candle series with the trend'), 'trend'],
  n_macross: [L('Скользящие 2/5 + M5/M15', 'MA 2/5 + M5/M15', 'MA 2/5 + M5/M15'), 'trend'],
  n_stochx: [L('Стохастик: крайние зоны 90/10', 'Stochastik: Extremzonen 90/10', 'Stochastic: extreme zones 90/10'), 'reversal'],
  n_alligator: [L('Аллигатор: пересечение', 'Alligator: Kreuzung', 'Alligator cross'), 'trend'],
  n_scrma: [L('Скринер: MA в одну сторону (M1 + M5 + M15)', 'Screener: MAs in eine Richtung (M1 + M5 + M15)', 'Screener: MAs one way (M1 + M5 + M15)'), 'trend'],
  n_algflat: [L('Аллигатор: раскрытие (и выход из флэта)', 'Alligator: Öffnung', 'Alligator: opening'), 'trend'],
  n_katy: [L('Williams + MACD + фрактал (видео)', 'Williams + MACD + Fraktal (Video)', 'Williams + MACD + fractal (video)'), 'trend'],
  n_fxedge: [L('Край диапазона (Форекс, не OTC)', 'Rand der Spanne (Forex, kein OTC)', 'Range edge (Forex, no OTC)'), 'reversal'],
  n_tweezer: [L('Пинцет', 'Pinzette', 'Tweezers'), 'reversal'],
  n_pin: [L('Разворот после импульса (пин-бар)', 'Umkehr nach Impuls (Pinbar)', 'Reversal after an impulse (pin bar)'), 'reversal'],
  n_spike5: [L('Скачок в начале пятиминутки', 'Sprung am Anfang der 5-Minuten-Kerze', 'Jump at the start of the 5-minute candle'), 'reversal'],
  n_emastart: [L('Начало движения: наклон EMA', 'Bewegungsbeginn: EMA-Neigung', 'Move start: EMA slope'), 'trend'],
  n_serrev: [L('Разворот после серии (пауза + разворотная свеча)', 'Umkehr nach Serie (Pause + Umkehrkerze)', 'Reversal after a series (pause + reversal candle)'), 'rev'],
  // Names start with 1 / 2 so the two are told apart at a glance (user 14.11.2026).
  n_levelstoch: [L('Пин-бар 1 + Stochastic', 'Pinbar 1 + Stochastic', 'Pin bar 1 + Stochastic'), 'rev'],
  n_lsweather: [L('Пин-бар 2 + Stochastic (погода рынка)', 'Pinbar 2 + Stochastic (Marktwetter)', 'Pin bar 2 + Stochastic (market weather)'), 'rev'],
};
// Strategy Lab (13.11.2026): the built logics of src/lab.js run as normal strategies (names are not translated).
const LAB = require('./lab');
for (const s of LAB.CATALOG.filter(s => s.impl)) META[s.id] = [L(s.name, s.name, s.name), 'lab'];
const NAMES = Object.fromEntries(Object.entries(META).map(([k, v]) => [k, v[0]]));

// Parameters per strategy: exactly the values the strategy (and the shared filters) really use – these are
// what the app shows. User values for other keys (the original app stored one long generic list for every
// strategy) are ignored. Reversal strategies get follow_move: true = trade with the move instead of against it;
// trend strategies get no_countertrend. Strategies with their own expiry key (sharp_expiry …) have no "expiry".
const FILTERS = { min_adx: 0, max_adx: 0, flat_pips: 0 };
const REV = { expiry: 60, ...FILTERS, follow_move: false };
// Trend strategies also get the level filter (no entry straight into a level, room in average candles).
const TREND = { expiry: 60, ...FILTERS, no_countertrend: false, room_check: true, room_min: 1 };
// Telegram-bot variants (bot: true / five_bot: true) – their own settings, shown next to the classic ones.
const SHARP_BOT = { bot: false, preclose_sec: 8, sharp_series: true, sharp_move: false, sharp_imp: 2, sharp_drop: 4, sharp_fresh: 5,
  sharp_m5: true, sharp_hours: false, sharp_adx: 0, sharp_day_only: false, sharp_buy: true, sharp_sell: true };
const FIVE_BOT = { five_bot: false, candle_ma: 5, five_er_min: 0.3, five_trend: true, five_adx_min: 20, five_sar: 4, five_confirm: true, five_room: 0.7 };
// Market rules for the reversal setups (see marketOk): volatile market only, no entry straight into a level.
const MARKET = { mk_vol: 1, mk_big: 1.8, mk_room: 1 };
// General market strictness (settings.mkt_level): 0 off, 1 soft, 2 medium, 3 strict. atr = ATR now / average ATR of the window.
const MKT_LEVELS = [null, { atr: 0.8, adx: 15, big: 0 }, { atr: 1, adx: 20, big: 1.5 }, { atr: 1.2, adx: 25, big: 2 }];
const DEFAULTS = {
  // 04.11.2026 (user): the series of candles is only the setup; the signal is the Stochastic turning out of its zone
  // (%K crosses 20 upwards after a fall / 80 downwards after a rise) within sharp_wait candles after the series.
  n_sharp: { sharp_expiry: 180, flat_pips: 0, sharp_on_rev: true, sharp_on_trend: false, sharp_rv_adx: 0, sharp_tr_adx: 25, sharp_min: 4, sharp_rsi: false, sharp_mirror: true,
    sharp_stoch: true, sharp_low: 20, sharp_high: 80, sharp_wait: 10, sharp_k: 14, sharp_ks: 3, sharp_k_late: 20, sharp_rsi_back: 10,
    sharp_trig: 'STOCH', sharp_exp_adapt: false, sharp_tr_deep: 6, sharp_tr_opp: 0, sharp_tr_atr: 3, sharp_tr_new: 3, sharp_tr_far: 1.5, sharp_tr_di: false, ...SHARP_BOT },
  // Reversal at a level (user's prompt of 28.10.2026): structure first (support/resistance from the history), the side
  // decides the direction (at resistance only PUT, at support only CALL), then model A (pin bar from the level) or
  // model B (vertical impulse into the level → big opposite candle). SD = average candle range of lr_sd_period candles.
  n_levelrev: { expiry: 60, ...MARKET, lr_min_strength: 4, lr_model_a: true, lr_model_b: true, lr_buy: true, lr_sell: true,
    lr_use_corridor: true, lr_use_beyond: true, lr_use_flat: true, lr_use_space: true,
    lr_a_prior: true, lr_a_touch: true, lr_a_tail: true, lr_a_body: true, lr_a_nose: true, lr_a_size: true,
    lr_b_count: true, lr_b_move: true, lr_b_avgbody: true, lr_b_steps: true, lr_b_zone: true, lr_b_body: true, lr_b_cover: true,
    lr_sd_period: 20, lr_lvl_len: 50, lr_lvl_skip: 2, lr_min_touches: 2, lr_zone_sd: 1, lr_zone_pad: 0.25, lr_near_sd: 1.5, lr_corridor_sd: 3,
    lr_space_sd: 2, lr_flat_bars: 10, lr_flat_sd: 2,
    lr_prior_bars: 2, lr_tail_pct: 60, lr_body_pct: 30, lr_nose_pct: 15, lr_pin_min_sd: 1,
    lr_imp_min: 3, lr_imp_max: 6, lr_imp_move_sd: 3, lr_vbody_pct: 60, lr_b_early: false, lr_b_early_pct: 60 },
  // V-reversal anywhere (model B of n_levelrev without the levels): a vertical run of candles, then a big candle against it.
  // Default = the user's examples: one big candle, then an opposite one at least as big (spike). The multi-candle run is
  // still possible (vr_imp_min > 1) but gave signals the user called junk.
  // Strong trend, entry at its start (user, 30.10.2026). Also the level filter of trend strategies (room_check).
  n_strongtrend: { expiry: 120, st_buy: true, st_sell: true, st_fade: false, st_use_m5: false, st_use_m15: false, st_adx: 25, st_fresh: 3, st_adx_max: 45, st_di_gap: 5,
    st_big_n: 3, st_big_k: 2, st_body_atr: 0.8, st_max_run: 5, st_ema: 20, st_max_ext: 2.5, room_check: true, room_min: 1,
    st_use_vortex: false, st_vortex_period: 14, st_use_macd: false, st_macd_fast: 12, st_macd_slow: 26, st_macd_signal: 9,
    st_use_rsi: false, st_rsi_period: 14, st_rsi_mid: 50, st_rsi_max: 0 },
  // Reversal after a deep fall (user's prompt of 29.10.2026), see deepRev(). Conservative: all rules on.
  n_deeprev: { expiry: 180, dr_buy: true, dr_sell: false, dr_min_conf: 6, dr_touches: 2, dr_zone_atr: 0.5, dr_near_atr: 0.7,
    dr_use_fall: true, dr_bear: 5, dr_imp_atr: 3, dr_use_pattern: true, dr_use_break: true, dr_break_atr: 1.2,
    dr_use_rsi: true, dr_rsi_lo: 30, dr_use_cross: true, dr_use_trend: true, dr_use_flat: true, dr_flat_atr: 3,
    dr_use_spike: true, dr_spike: 3, dr_use_m1: true, dr_late_atr: 0, dr_room: 0 },
  n_ma25: { m25_expiry: 120, ...FILTERS, no_countertrend: false, room_check: false, room_min: 1, m25_fast: 2, m25_slow: 5, m25_fast_type: 'SMA', m25_slow_type: 'SMA', m25_buy: true, m25_sell: true, m25_live: false, m25_vol: 0,
    m25_quiet: 0, m25_gap: 0, m25_trend: 0, m25_body: 0, m25_rsi: false, m25_rsi_max: 70 },
  n_stochenv: { ...REV, env_period: 20, env_pct: 0.1, stoch_k: 5, stoch_zone: 20 },
  // Mean reversion (07.11.2026, chosen from the raw_pb tests): close beyond Bollinger, RSI 2 at an extreme, flat market (ADX).
  // Live (user, 07.11.2026): a sharp move at the start of the forming candle, entry now in its direction. Untested (no tick history).
  // Experiment (user, 07.11.2026): ADX alone. ax_dir UP: ADX crosses ax_level upwards, entry with the upper DI;
  // DOWN: crosses it downwards, entry against the upper DI (the fading move); BOTH = either.
  n_adxonly: { expiry: 60, ax_level: 25, ax_period: 14, ax_dir: 'BOTH' },
  // User picture (08.11.2026): series one way, small pause candle, reversal candle closing beyond the pause and the fast EMA.
  // raw_pb M1 test: 48–50 % in every variant (break-even ~54 %); added on the user's explicit wish.
  // User 09.11.2026: trend from M5, entry on S15 candles, expiry 1 min. Run on S15 (strat_tfs), M1 works too.
  n_zone: { expiry: 180 },
  n_trend15: { expiry: 60, tr_m5_ema: 50, tr_adx: 20, tr_ema: 20, tr_pull: 6, tr_ext: 1.5, tr_buy: true, tr_sell: true, tr_side: 0, tr_steps: 0, tr_nopull: false, tr_turn: false, tr_confirm: true, tr_cross: false, tr_cross_tf: 'ENTRY', tr_cross_vol: 1, tr_cross_flat: true, tr_tf: 'M5', tr_ma: 'EMA', tr_mode_adx: 0, tr_saw: 0, tr_fresh: 0, tr_mode: 'BOUNCE', tr_adx_period: 14, tr_slope_pct: 0 },
  // 11.11.2026 (user's 1.0.199 list), experiments, untested live (no tick history):
  n_preclose: { expiry: 60, pc_sec: 5, pc_atr: 0.8, pc_back: 30 },
  n_spike5: { sp_early: 15, sp_rev: true, sp_cont: true, sp_buy: true, sp_sell: true, sp_m5: true, sp_atr: 0.8, sp_rev_exp: 120, sp_after: 2, sp_cont_exp: 120, sp_m10: false, sp_atr10: 0.6, sp_rev_exp10: 120, sp_after10: 3, sp_cont_exp10: 180, sp_m15: false, sp_atr15: 0.5, sp_rev_exp15: 120, sp_after15: 2, sp_cont_exp15: 120 },
  n_fractal: { expiry: 120, fr_early: false, fr_far: 1.5, fr_lookback: 30 },
  n_run: { rs_chaos_on: true, rs_chaos: 0.4, rs_chaos_n: 12, rs_m_run: true, rs_tf: 'M1', expiry: 120, rs_buy: true, rs_sell: true, rs_min: 4, rs_atr: 0.5, rs_adx_on: true, rs_adx_min: 0, rs_room: 0, rs_cross: false, rs_series: true, rs_cross_fast: 5, rs_cross_slow: 21, rs_cross_after: 0,
    rs_m_zone: false, rs_z_tf: 'M5', rs_z_exp: 120, rs_z_buy: true, rs_z_sell: true, rs_z_n: 2, rs_z_touch: 2, rs_z_width: 0.5, rs_z_gap: 5,
    rs_m_pull: false, rs_p_tf: 'M5', rs_p_exp: 120, rs_p_buy: true, rs_p_sell: true, rs_p_trend: 3, rs_p_max: 2, rs_p_depth: 50, rs_p_di: true, rs_p_adx: 0 },
  n_macross: { expiry: 120, ma_tf: 'M2', ma_type: 'EMA', ma_fast: 2, ma_slow: 5, ma_m5: true, ma_m15: true, ma_m15age: false, ma_m15ok: false, ma_prev: false, ma_buy: true, ma_sell: true, ma_body: 0.3, ma_early: 15, ma_trade: 'ALL', ma_adx: 20, ma_mode: 'NEW', ma_m2f: true, ma_saw_on: false, ma_saw: 35, ma_saw_n: 6, ma_atr_on: false, ma_atr: 0.8, ma_rsi: true, ma_rsi_n: 14, ma_rsi_mid: 50, ma_rsi_max: 70, ma_vol_min: 0, ma_vol_max: 0 },
  n_stochx: { expiry: 120, st_k: 14, st_ks: 3, st_d: 3, st_hi: 90, st_lo: 10, st_buy: true, st_sell: true, st_confirm: true, st_engulf: true, st_strict: true, st_macd: true, st_mzero: false, st_mcross: true, st_mf: 8, st_ms: 21, st_mg: 5, st_mwin: 5 },
  n_alligator: { expiry: 120, al_mode: 'WAKE', al_buy: true, al_sell: true, al_jaw: 13, al_jaw_s: 8, al_teeth: 8, al_teeth_s: 5, al_lips: 5, al_lips_s: 3 },
  n_scrma: { expiry: 120, sm_ma10: true, sm_ma20: true, sm_ma50: true, sm_ma100: false, sm_m1: true, sm_m5: true, sm_m15: true, sm_m30: false, sm_h1: false, sm_h4: false, sm_d1: false, sm_strict: false, sm_buy: true, sm_sell: true },
  n_algflat: { expiry: 120, af_flat: false, af_far: 1.5, af_zone: 80, af_n: 12, af_rng: 3, af_sleep: 60, af_brk: true, af_col: true, af_buy: true, af_sell: true, af_jaw: 13, af_jaw_s: 8, af_teeth: 8, af_teeth_s: 5, af_lips: 5, af_lips_s: 3 },
  n_katy: { expiry: 120, kt_st_on: true, kt_sk: 14, kt_sks: 3, kt_sd: 3, kt_macd_on: false, kt_mf: 11, kt_ms: 12, kt_mg: 8, kt_win: 1, kt_wr: 11, kt_wr_hi: 20, kt_wr_lo: 80, kt_cnd: 2, kt_fr: true, kt_frw: 3, kt_buy: true, kt_sell: true },
  n_fxedge: { expiry: 900, fx_hours: 'BEST', fx_pairs: 'BEST', fx_rng: 4, fx_zone: 0.15, fx_st: 90, fx_buy: true, fx_sell: true, fx_otc: false },
  n_tweezer: { expiry: 120, tw_tf: 'M1', tw_buy: true, tw_sell: true, tw_tol: 0.1, tw_ext: 10, tw_trend: 'OFF', tw_early: 10, tw_run: 3 },
  n_pin: { expiry: 180, pn_tf: 'M1', pn_buy: true, pn_sell: true, pn_imp_n: 3, pn_big_n: 3, pn_big_atr: 0.8, pn_min_atr: 0, pn_stop: 0.5, pn_tail_on: true, pn_tail: 50, pn_early_on: false, pn_early: 15, pn_ema_on: false, pn_ema: 50 },
  n_emastart: { expiry: 120, es_mode: 'START', es_tf: 'M5', es_ma: 'EMA', es_period: 50, es_bars: 5, es_slope: 20, es_side: true, es_adx: 0, es_adx_period: 14, es_fresh: 0, es_fast: 20, es_pull: 6, es_ext: 1.5, es_confirm: true, es_buy: true, es_sell: true },
  n_market: { expiry: 120, rk_ma: 'EMA', rk_period: 50, rk_slope: 3, rk_slope_pct: 0, rk_fresh: 1, rk_m5: true, rk_m15: true, rk_pierce: true, rk_st_hi: 80 },
  n_serrev: { expiry: 60, sr_min: 3, sr_move: 1.5, sr_pause: 0.5, sr_ema: 9, sr_ema_on: false, sr_early: false, sr_adx: 0, sr_vol: 0, sr_big: 0 },
  // im_dir AGAINST (user, 08.11.2026): entry against the move – scaled history test (M3 as M1) gave 56–57 % at 2 min from 1.5 ATR.
  n_impulse: { expiry: 60, im_atr: 1, im_sec: 30, im_back: 25, im_no_otc: false, im_dir: 'WITH' },
  n_bbrsi: { expiry: 300, bb_period: 20, bb_mult: 3, bb_rsi: 2, bb_adx: 25 },
  // From the user's written prompt, 07.11.2026 (see S.n_levelstoch).
  n_levelstoch: { expiry: 300, ls_stoch_k: 3, ls_stoch_slow: 1, ls_stoch_d: 1, ls_atr_period: 14, ls_level: false, ls_level_tf: 'PIN', ls_m5_on: false, ls_m5_body: 1, ls_tf: 'M5', ls_no_otc: false, ls_hour_from: 0, ls_hour_to: 24, ls_touches: 2, ls_zone_atr: 0.5, ls_saw: 3, ls_stoch_zone: 20, ls_big_atr: 1.5, ls_flat_on: true, ls_flat_tf: 'M5', ls_flat_period: 14, ls_flat_adx: 23 },
  // Same + market weather filters (see S.n_lsweather); tested on OTC around the clock, so OTC and all hours on by default.
  n_lsweather: { expiry: 300, ls_stoch_k: 3, ls_stoch_slow: 1, ls_stoch_d: 1, ls_atr_period: 14, ls_level: false, ls_level_tf: 'PIN', ls_m5_on: false, ls_m5_body: 1, ls_tf: 'M5', ls_no_otc: false, ls_hour_from: 0, ls_hour_to: 24, ls_touches: 2, ls_zone_atr: 0.5, ls_saw: 3, ls_stoch_zone: 20, ls_big_atr: 1.5,
    lw_trend_on: true, lw_ema: 50, lw_slope_min: 0, lw_slope_pct: 0, lw_adx_on: true, lw_adx_tf: 'M5', lw_adx_period: 14, lw_adx_min: 23, lw_atr_on: true, lw_atr_period: 14, lw_atr_max: 1 },
  // Entry with the trend once the pullback has ended (see S.n_trendpull).
  n_trendpull: { ...TREND, expiry: 120, min_adx: 0, room_check: false, tp_buy: true, tp_sell: true, tp_right: 2, tp_depth_min: 38.2, tp_depth_max: 61.8,
    tp_bars_max: 5, tp_imp_atr: 2, tp_room_atr: 0.5, tp_candle_atr: 1.5, tp_ema: 20, tp_first: true, tp_return_max: 50 },
};

// Strong-trend presets start from "all extras off, no higher timeframes" so a preset never keeps a stray switch.
const ST_OFF = { st_use_vortex: false, st_use_macd: false, st_use_rsi: false, st_use_m5: false, st_use_m15: false };
// Ready-made setting combinations (one tap in the app).
const NM1 = L('Очень часто', 'Sehr oft', 'Very often'), NM2 = L('Часто', 'Oft', 'Often'), NM3 = L('Средне', 'Mittel', 'Medium'), NM4 = L('Строже', 'Strenger', 'Stricter'), NM5 = L('Строго', 'Streng', 'Strict');
const PRESETS = {
  // Clean-trend strictness (user 09.11.2026).
  n_trend15: [
    { name: L('1 Мягко', '1 Locker', '1 Loose'), values: { tr_adx: 20, tr_side: 70, tr_steps: 0, tr_ext: 1.5 } },
    { name: L('2 Средне', '2 Mittel', '2 Medium'), values: { tr_adx: 25, tr_side: 80, tr_steps: 2, tr_ext: 1.5 } },
    { name: L('3 Строже', '3 Strenger', '3 Stricter'), values: { tr_adx: 25, tr_side: 90, tr_steps: 3, tr_ext: 1.2 } },
    { name: L('4 Строго', '4 Streng', '4 Strict'), values: { tr_adx: 30, tr_side: 100, tr_steps: 3, tr_ext: 1 } },
  ],
  // Strictness against flat signals (user 08.11.2026). raw_pb M1 ~28 days, early mode: all levels 49–52 % – they remove flat signals, not losses.
  n_serrev: [
    { name: L('1 Мягко', '1 Locker', '1 Loose'), values: { sr_adx: 20, sr_vol: 0.8, sr_big: 0, sr_move: 1.5, sr_min: 3 } },
    { name: L('2 Средне', '2 Mittel', '2 Medium'), values: { sr_adx: 25, sr_vol: 1, sr_big: 1.5, sr_move: 2, sr_min: 3 } },
    { name: L('3 Строже', '3 Strenger', '3 Stricter'), values: { sr_adx: 30, sr_vol: 1.2, sr_big: 2, sr_move: 2.5, sr_min: 3 } },
    { name: L('4 Строго', '4 Streng', '4 Strict'), values: { sr_adx: 35, sr_vol: 1.5, sr_big: 2.5, sr_move: 3, sr_min: 4 } },
  ],
  n_impulse: [
    { name: L('Чаще', 'Öfter', 'More often'), values: { im_atr: 0.7, im_sec: 40, im_back: 35 } },
    { name: L('Средне', 'Mittel', 'Medium'), values: { im_atr: 1, im_sec: 30, im_back: 25 } },
    { name: L('Строго', 'Streng', 'Strict'), values: { im_atr: 1.5, im_sec: 20, im_back: 15 } },
    { name: L('Против рывка, 2 мин', 'Gegen den Schub, 2 Min', 'Against the move, 2 min'), values: { im_atr: 1.5, im_sec: 20, im_back: 15, im_dir: 'AGAINST', expiry: 120 } },
  ],
  n_bbrsi: [
    { name: L('Чаще', 'Öfter', 'More often'), values: { bb_mult: 2.5, bb_rsi: 5, bb_adx: 20, expiry: 180 } },
    { name: L('Строго', 'Streng', 'Strict'), values: { bb_mult: 3, bb_rsi: 2, bb_adx: 25, expiry: 300 } },
  ],
  n_stochenv: [
    { name: NM1, values: { env_pct: 0.05, stoch_zone: 30 } },
    { name: NM2, values: { env_pct: 0.07, stoch_zone: 25 } },
    { name: NM3, values: { env_pct: 0.1, stoch_zone: 20 } },
    { name: NM4, values: { env_pct: 0.15, stoch_zone: 20 } },
    { name: NM5, values: { env_pct: 0.2, stoch_zone: 15 } },
  ],
  n_deeprev: [
    { name: NM1, values: { dr_min_conf: 5, dr_touches: 2, dr_use_cross: false, dr_use_m1: false } },
    { name: NM2, values: { dr_min_conf: 5, dr_touches: 2, dr_use_cross: false, dr_use_m1: true } },
    { name: NM3, values: { dr_min_conf: 6, dr_touches: 2, dr_use_cross: true, dr_use_m1: true } },
    { name: NM4, values: { dr_min_conf: 7, dr_touches: 2, dr_use_cross: true, dr_use_m1: true } },
    { name: NM5, values: { dr_min_conf: 8, dr_touches: 3, dr_use_cross: true, dr_use_m1: true } },
  ],
  // Strictness levels (user, 06.11.2026). "Medium" = the strategy's defaults; expiry stays the user's. Results: TESTS.
  n_sharp: [
    { name: L('Очень часто', 'Sehr oft', 'Very often'), values: { bot: false, sharp_stoch: true, sharp_rsi: false, sharp_min: 3, sharp_low: 30, sharp_high: 70, sharp_wait: 15 } },
    { name: L('Часто', 'Oft', 'Often'), values: { bot: false, sharp_stoch: true, sharp_rsi: false, sharp_min: 3, sharp_low: 25, sharp_high: 75, sharp_wait: 10 } },
    { name: L('Средне', 'Mittel', 'Medium'), values: { bot: false, sharp_stoch: true, sharp_rsi: false, sharp_min: 4, sharp_low: 20, sharp_high: 80, sharp_wait: 10 } },
    { name: L('Строже', 'Strenger', 'Stricter'), values: { bot: false, sharp_stoch: true, sharp_rsi: false, sharp_min: 5, sharp_low: 20, sharp_high: 80, sharp_wait: 8 } },
    { name: L('Строго', 'Streng', 'Strict'), values: { bot: false, sharp_stoch: true, sharp_rsi: false, sharp_min: 5, sharp_low: 15, sharp_high: 85, sharp_wait: 5 } },
    { name: L('С подтверждением RSI', 'Mit RSI-Bestätigung', 'With RSI confirmation'), values: { bot: false, sharp_stoch: true, sharp_rsi: true, sharp_min: 4, sharp_low: 20, sharp_high: 80, sharp_wait: 10 } },
  ],
  n_trendpull: [
    { name: L('Очень часто', 'Sehr oft', 'Very often'), values: { tp_depth_min: 23.6, tp_depth_max: 78.6, tp_bars_max: 8, tp_imp_atr: 1, tp_room_atr: 0.2, tp_candle_atr: 2.5, min_adx: 0 } },
    { name: L('Часто', 'Oft', 'Often'), values: { tp_depth_min: 30, tp_depth_max: 70, tp_bars_max: 6, tp_imp_atr: 1.5, tp_room_atr: 0.3, tp_candle_atr: 2, min_adx: 0 } },
    { name: L('Средне', 'Mittel', 'Medium'), values: { tp_depth_min: 38.2, tp_depth_max: 61.8, tp_bars_max: 5, tp_imp_atr: 2, tp_room_atr: 0.5, tp_candle_atr: 1.5, min_adx: 0 } },
    { name: L('Строже', 'Strenger', 'Stricter'), values: { tp_depth_min: 38.2, tp_depth_max: 61.8, tp_bars_max: 4, tp_imp_atr: 2.5, tp_room_atr: 0.7, tp_candle_atr: 1.2, min_adx: 0 } },
    { name: L('Строго', 'Streng', 'Strict'), values: { tp_depth_min: 38.2, tp_depth_max: 61.8, tp_bars_max: 3, tp_imp_atr: 3, tp_room_atr: 1, tp_candle_atr: 1.2, min_adx: 20 } },
  ],
  // Level 3 = exactly the user's prompt. Measured 28.10.2026 on 17 pairs / ~1.5 h: strict 0–2, medium ~8, soft ~14 signals.
  n_levelrev: [
    { name: L('Мягко', 'Locker', 'Loose'), values: { lr_min_strength: 4, lr_min_touches: 2, lr_near_sd: 2, lr_space_sd: 1.5, lr_corridor_sd: 2,
      lr_flat_sd: 1.5, lr_prior_bars: 1, lr_tail_pct: 50, lr_body_pct: 35, lr_nose_pct: 25, lr_pin_min_sd: 0.7,
      lr_imp_min: 2, lr_imp_move_sd: 2, lr_vbody_pct: 50 } },
    { name: L('Средне', 'Mittel', 'Medium'), values: { lr_min_strength: 4, lr_min_touches: 2, lr_near_sd: 1.5, lr_space_sd: 2, lr_corridor_sd: 3,
      lr_flat_sd: 2, lr_prior_bars: 1, lr_tail_pct: 50, lr_body_pct: 35, lr_nose_pct: 25, lr_pin_min_sd: 0.7,
      lr_imp_min: 2, lr_imp_move_sd: 2, lr_vbody_pct: 50 } },
    { name: L('Строго (как в промте)', 'Streng (wie im Prompt)', 'Strict (as in the prompt)'), values: { lr_min_strength: 4, lr_min_touches: 2,
      lr_near_sd: 1.5, lr_space_sd: 2, lr_corridor_sd: 3, lr_flat_sd: 2, lr_prior_bars: 2, lr_tail_pct: 60, lr_body_pct: 30, lr_nose_pct: 15,
      lr_pin_min_sd: 1, lr_imp_min: 3, lr_imp_move_sd: 3, lr_vbody_pct: 60 } },
  ],
  // V-reversal, measured 28.10.2026 (17 OTC pairs, 2 h, M1): loose 35 signals 63 %, medium 17 / 71 %, strict 13 / 69 % at 2 min
  // (1 min ~56 %, 3 min ~53 % – the bounce is short, so expiry 120 s).
  // Strong trend, measured 30.10.2026 (~5 days, 13 pairs): with the trend 37–41 % (loses); against the impulse with
  // candles ≥ 0.6 ATR 131 signals, 60 / 58 / 58 % at 1 / 2 / 3 min; M5/M15 agreement cut signals without a clear gain.
  // Combinations from the grid search of 30.10.2026 (chosen on 3 days, checked on 2 other days), see TESTS.
  n_strongtrend: [
    { name: L('Против импульса · база', 'Gegen den Impuls · Basis', 'Against the impulse · base'),
      values: { ...ST_OFF, expiry: 60, st_fade: true, st_body_atr: 0.6, st_adx: 25 } },
    { name: L('+ Vortex 7', '+ Vortex 7', '+ Vortex 7'),
      values: { ...ST_OFF, expiry: 60, st_fade: true, st_body_atr: 0.6, st_adx: 25, st_use_vortex: true, st_vortex_period: 7 } },
    { name: L('Строже: ADX 30 + MACD 12/26/9', 'Strenger: ADX 30 + MACD 12/26/9', 'Stricter: ADX 30 + MACD 12/26/9'),
      values: { ...ST_OFF, expiry: 60, st_fade: true, st_body_atr: 0.6, st_adx: 30, st_use_macd: true, st_macd_fast: 12, st_macd_slow: 26, st_macd_signal: 9 } },
    { name: L('Vortex 7 + MACD 6/13/5 · 3 мин', 'Vortex 7 + MACD 6/13/5 · 3 Min', 'Vortex 7 + MACD 6/13/5 · 3 min'),
      values: { ...ST_OFF, expiry: 180, st_fade: true, st_body_atr: 0.6, st_adx: 25, st_use_vortex: true, st_vortex_period: 7, st_use_macd: true, st_macd_fast: 6, st_macd_slow: 13, st_macd_signal: 5 } },
    { name: NM1, values: { ...ST_OFF, st_adx: 20, st_fresh: 5, st_di_gap: 2, st_big_k: 2, st_body_atr: 0.3, st_max_run: 8 } },
    { name: NM2, values: { ...ST_OFF, st_adx: 20, st_fresh: 5, st_di_gap: 3, st_big_k: 2, st_body_atr: 0.5, st_max_run: 7 } },
    { name: NM3, values: { ...ST_OFF, st_adx: 25, st_fresh: 4, st_di_gap: 4, st_big_k: 2, st_body_atr: 0.6, st_max_run: 6 } },
    { name: NM4, values: { ...ST_OFF, st_adx: 25, st_fresh: 3, st_di_gap: 5, st_big_k: 2, st_body_atr: 0.8, st_max_run: 5 } },
    { name: NM5, values: { ...ST_OFF, st_adx: 30, st_fresh: 3, st_di_gap: 7, st_big_k: 2, st_body_atr: 0.9, st_max_run: 5 } },
  ],
  // MA 2/5: fewer and better crosses. Measured 28.10.2026 (17 OTC pairs, 90 min, 2 min expiry): only "calm before" raised
  // the win rate (none 291 signals 52 %, 8 → 53 / 56 %, 10 → 33 / 72 %, 12 → 17 / 81 %); trend EMA, RSI, body, ADX did not.
  n_ma25: [
    { name: NM1, values: { m25_quiet: 5, m25_gap: 0, m25_trend: 0, m25_body: 0, m25_rsi: false, m25_vol: 0, min_adx: 0, room_check: false } },
    { name: NM2, values: { m25_quiet: 8, m25_gap: 0, m25_trend: 0, m25_body: 0, m25_rsi: false, m25_vol: 0, min_adx: 0, room_check: false } },
    { name: NM3, values: { m25_quiet: 10, m25_gap: 0, m25_trend: 0, m25_body: 0, m25_rsi: false, m25_vol: 0, min_adx: 0, room_check: false } },
    { name: NM4, values: { m25_quiet: 12, m25_gap: 0, m25_trend: 0, m25_body: 0, m25_rsi: false, m25_vol: 0, min_adx: 0, room_check: false } },
    { name: NM5, values: { m25_quiet: 15, m25_gap: 0, m25_trend: 0, m25_body: 0, m25_rsi: false, m25_vol: 0, min_adx: 0, room_check: false } },
  ],
};

// Backtest results shown in the strategy (folded, opened by a tap). Rows: [variant, ...values].
const PROFILE_NOTE = L('Winrate, %. M1, 12 пар, 8000 минут на пару, обычный рынок (не OTC), без задержек. Безубыток: 54 % при выплате 85 %. Это один период, выбор лучшей клетки завышает результат, а при малом числе сигналов цифры почти случайны; преимущество не доказано.', 'Trefferquote, %. M1, 12 Paare, 8000 Minuten je Paar, normaler Markt (kein OTC), ohne Verzögerung. Break-even: 54 % bei 85 % Auszahlung. Ein Zeitraum; die beste Zelle auszuwählen überschätzt das Ergebnis, bei wenigen Signalen sind die Zahlen fast Zufall; kein Vorteil belegt.', 'Win rate, %. M1, 12 pairs, 8000 minutes per pair, normal market (not OTC), no delays. Break-even: 54 % at 85 % payout. One period; picking the best cell overstates the result, and with few signals the numbers are almost random; no edge proven.');
const TESTS = {
  n_stochenv: [{
    title: L('Проверка профилей на истории', 'Prüfung der Profile auf der Historie', 'Profile test on history'),
    cols: [L('Профиль', 'Profil', 'Profile'), L('Сигн./пара/день', 'Sign./Paar/Tag', 'Sign./pair/day'), '1 м', '2 м', '3 м', '5 м'],
    rows: [
      [L('1 Очень часто', '1 Sehr oft', '1 Very often'), '21', '51,3', '52,6', '51,7', '51,5'],
      [L('2 Часто', '2 Oft', '2 Often'), '9,6', '52,8', '54,4', '52,2', '54,6'],
      [L('3 Средне', '3 Mittel', '3 Medium'), '3,4', '53,0', '57,9', '56,0', '54,1'],
      [L('4 Строже', '4 Strenger', '4 Stricter'), '0,8', '52,2', '62,3', '60,3', '60,3'],
      [L('5 Строго', '5 Streng', '5 Strict'), '0,2', '66,7', '73,3', '60,0', '73,3'],
    ],
    note: PROFILE_NOTE,
  }],
  n_ma25: [{
    title: L('Проверка профилей на истории', 'Prüfung der Profile auf der Historie', 'Profile test on history'),
    cols: [L('Профиль', 'Profil', 'Profile'), L('Сигн./пара/день', 'Sign./Paar/Tag', 'Sign./pair/day'), '1 м', '2 м', '3 м', '5 м'],
    rows: [
      [L('1 Очень часто', '1 Sehr oft', '1 Very often'), '62', '49,1', '50,1', '49,9', '49,3'],
      [L('2 Часто', '2 Oft', '2 Often'), '26', '49,4', '51,3', '50,0', '48,6'],
      [L('3 Средне', '3 Mittel', '3 Medium'), '14', '49,1', '50,8', '49,3', '48,6'],
      [L('4 Строже', '4 Strenger', '4 Stricter'), '7,4', '50,2', '54,0', '50,7', '49,4'],
      [L('5 Строго', '5 Streng', '5 Strict'), '3,2', '50,5', '53,3', '50,7', '50,5'],
    ],
    note: PROFILE_NOTE,
  }],
  n_deeprev: [{
    title: L('Проверка профилей на истории', 'Prüfung der Profile auf der Historie', 'Profile test on history'),
    cols: [L('Профиль', 'Profil', 'Profile'), L('Сигн./пара/день', 'Sign./Paar/Tag', 'Sign./pair/day'), '1 м', '2 м', '3 м', '5 м'],
    rows: [
      [L('1 Очень часто', '1 Sehr oft', '1 Very often'), '6,1', '49,1', '49,8', '50,7', '48,7'],
      [L('2 Часто', '2 Oft', '2 Often'), '1,1', '51,0', '55,1', '53,1', '47,5'],
      [L('3 Средне', '3 Mittel', '3 Medium'), '0,3', '50,0', '59,3', '50,0', '43,3'],
      [L('4 Строже', '4 Strenger', '4 Stricter'), '0,3', '50,0', '54,5', '45,8', '44,0'],
      [L('5 Строго', '5 Streng', '5 Strict'), '0,1', '53,8', '58,3', '50,0', '38,5'],
    ],
    note: PROFILE_NOTE,
  }],
  n_sharp: [{
    title: L('Проверка профилей на истории', 'Prüfung der Profile auf der Historie', 'Profile test on history'),
    cols: [L('Профиль', 'Profil', 'Profile'), L('Сигн./пара/день', 'Sign./Paar/Tag', 'Sign./pair/day'), '1 м', '2 м', '3 м', '5 м'],
    rows: [
      [L('1 Очень часто', '1 Sehr oft', '1 Very often'), '15', '51,3', '49,9', '50,2', '50,2'],
      [L('2 Часто', '2 Oft', '2 Often'), '18', '52,2', '52,0', '51,0', '51,8'],
      [L('3 Средне', '3 Mittel', '3 Medium'), '13', '52,8', '53,1', '51,6', '51,4'],
      [L('4 Строже', '4 Strenger', '4 Stricter'), '5,6', '54,0', '54,7', '53,9', '53,1'],
      [L('5 Строго', '5 Streng', '5 Strict'), '6,6', '51,8', '54,6', '51,8', '52,2'],
      [L('6 С подтверждением RSI', '6 Mit RSI-Bestätigung', '6 With RSI confirmation'), '7,4', '55,6', '54,4', '53,1', '52,1'],
    ],
    note: PROFILE_NOTE,
  }],
  n_trendpull: [{
    title: L('Проверка профилей на истории', 'Prüfung der Profile auf der Historie', 'Profile test on history'),
    cols: [L('Профиль', 'Profil', 'Profile'), L('Сигн./пара/день', 'Sign./Paar/Tag', 'Sign./pair/day'), '1 м', '2 м', '3 м', '5 м'],
    rows: [
      [L('1 Очень часто', '1 Sehr oft', '1 Very often'), '1,7', '48,3', '49,7', '45,9', '46,4'],
      [L('2 Часто', '2 Oft', '2 Often'), '1,1', '49,5', '52,0', '47,4', '46,5'],
      [L('3 Средне', '3 Mittel', '3 Medium'), '0,6', '40,4', '42,9', '42,0', '44,2'],
      [L('4 Строже', '4 Strenger', '4 Stricter'), '0,4', '25,8', '38,2', '45,7', '47,2'],
      [L('5 Строго', '5 Streng', '5 Strict'), '0,2', '25,0', '30,8', '42,9', '50,0'],
    ],
    note: PROFILE_NOTE,
  }],
  n_strongtrend: [{
    title: L('Проверка профилей на истории', 'Prüfung der Profile auf der Historie', 'Profile test on history'),
    cols: [L('Профиль', 'Profil', 'Profile'), L('Сигн./пара/день', 'Sign./Paar/Tag', 'Sign./pair/day'), '1 м', '2 м', '3 м', '5 м'],
    rows: [
      [L('5 Очень часто', '5 Sehr oft', '5 Very often'), '3,8', '50,2', '49,2', '47,0', '46,2'],
      [L('6 Часто', '6 Oft', '6 Often'), '2,3', '53,3', '50,3', '48,2', '44,1'],
      [L('7 Средне', '7 Mittel', '7 Medium'), '0,8', '53,2', '50,0', '50,0', '41,8'],
      [L('8 Строже', '8 Strenger', '8 Stricter'), '0,3', '56,0', '57,7', '65,4', '42,3'],
      [L('9 Строго', '9 Streng', '9 Strict'), '0,1', '42,9', '37,5', '44,4', '55,6'],
    ],
    note: PROFILE_NOTE,
  }, {
    title: L('Лучшие сочетания индикаторов (пресеты 1–4)', 'Beste Indikator-Kombinationen (Presets 1–4)', 'Best indicator combinations (presets 1–4)'),
    cols: [L('Пресет', 'Preset', 'Preset'), L('Настройки', 'Einstellungen', 'Settings'), L('Экспир.', 'Ablauf', 'Expiry'), L('Сигналов / 5 дн.', 'Signale / 5 T.', 'Signals / 5 d'), L('Отбор', 'Auswahl', 'Choice'), L('Проверка', 'Prüfung', 'Check')],
    rows: [
      ['1', L('M1 · против импульса · свечи ≥ 0,6 ATR · ADX ≥ 25 · без доп. индикаторов', 'M1 · gegen den Impuls · Kerzen ≥ 0,6 ATR · ADX ≥ 25 · ohne Zusatz', 'M1 · against the impulse · candles ≥ 0.6 ATR · ADX ≥ 25 · no extras'), '1 мин', '131', '58%', '62%'],
      ['2', L('как 1 + Vortex период 7', 'wie 1 + Vortex Periode 7', 'as 1 + Vortex period 7'), '1 мин', '128', '60%', '62%'],
      ['3', L('как 1, но ADX ≥ 30 + MACD 12/26/9', 'wie 1, aber ADX ≥ 30 + MACD 12/26/9', 'as 1 but ADX ≥ 30 + MACD 12/26/9'), '1 мин', '67', '61%', '65%'],
      ['4', L('как 1 + Vortex 7 + MACD 6/13/5', 'wie 1 + Vortex 7 + MACD 6/13/5', 'as 1 + Vortex 7 + MACD 6/13/5'), '3 мин', '120', '60%', '54%'],
    ],
    note: L('«Отбор» — первые 3 дня, на них сочетание выбрано; «Проверка» — 2 других дня, которые в выбор не входили (честная цифра). RSI ничего не добавил: после серии больших свечей он и так на стороне импульса. Пресет 1 — простой и надёжный, 3 — реже, но строже. Можно включить несколько пресетов сразу. По тренду (без «против импульса») на истории проигрывал. Это история, не гарантия.',
      '„Auswahl“ = die ersten 3 Tage, auf denen die Kombination gewählt wurde; „Prüfung“ = 2 andere Tage, die nicht in die Wahl eingingen (ehrliche Zahl). RSI brachte nichts: nach großen Kerzen steht er ohnehin auf der Seite des Impulses. Preset 1 einfach und verlässlich, 3 seltener, aber strenger. Mehrere Presets gleichzeitig möglich. Mit dem Trend verlor im Test. Historie, keine Garantie.',
      '"Choice" = the first 3 days the combination was chosen on; "Check" = 2 other days not used for the choice (the honest number). RSI added nothing: after big candles it is on the impulse side anyway. Preset 1 simple and reliable, 3 rarer but stricter. Several presets at once allowed. With the trend lost in the test. History, not a guarantee.'),
  }, {
    title: L('Результаты проверки на истории (30.10.2026, ~5 дней, 13 пар)', 'Testergebnisse auf der Historie (30.10.2026, ~5 Tage, 13 Paare)', 'Backtest results (30.10.2026, ~5 days, 13 pairs)'),
    cols: [L('Вариант', 'Variante', 'Variant'), L('Сигналов в день', 'Signale pro Tag', 'Signals per day'), ...[1, 2, 3, 5].map(m => L(`${m} мин`, `${m} Min`, `${m} min`))],
    rows: [
      [L('По тренду, без фильтров', 'Mit dem Trend, ohne Filter', 'With the trend, no filters'), '5,5', '37%', '41%', '30%', '48%'],
      [L('По тренду + M5 + M15', 'Mit dem Trend + M5 + M15', 'With the trend + M5 + M15'), '3,9', '42%', '32%', '37%', '58%'],
      [L('Против импульса, свечи 0,8 ATR', 'Gegen den Impuls, Kerzen 0,8 ATR', 'Against the impulse, candles 0.8 ATR'), '6,5', '66%', '56%', '69%', '50%'],
      [L('Против импульса + M15', 'Gegen den Impuls + M15', 'Against the impulse + M15'), '4,9', '63%', '63%', '67%', '46%'],
      [L('Против импульса, свечи 0,6 ATR', 'Gegen den Impuls, Kerzen 0,6 ATR', 'Against the impulse, candles 0.6 ATR'), '26,6', '60%', '58%', '58%', '50%'],
      [L('Против импульса 0,6 + M15', 'Gegen den Impuls 0,6 + M15', 'Against the impulse 0.6 + M15'), '15,6', '58%', '63%', '57%', '49%'],
    ],
    note: L('Выводы: по тренду проигрывает во всех вариантах, M5/M15 это не исправляют. Против импульса выигрывает на 1–3 минутах, на 5 минутах эффект пропадает. Самый надёжный — против импульса, свечи от 0,6 ATR (131 сигнал, ~58–60 %). Это история, не гарантия — проверяйте на демо.',
      'Fazit: mit dem Trend verliert in allen Varianten, M5/M15 ändern das nicht. Gegen den Impuls gewinnt auf 1–3 Minuten, auf 5 Minuten verschwindet der Effekt. Am verlässlichsten: gegen den Impuls, Kerzen ab 0,6 ATR (131 Signale, ~58–60 %). Historie, keine Garantie – auf Demo prüfen.',
      'Conclusion: with the trend loses in every variant, M5/M15 do not fix it. Against the impulse wins at 1–3 minutes, gone at 5 minutes. Most reliable: against the impulse, candles from 0.6 ATR (131 signals, ~58–60 %). History, not a guarantee – test on demo.'),
  }],
};

// Settings shown in blocks: each block says what it decides and which way is stricter. Keys not listed go to the end.
const MARKET_GROUP = { title: L('0 · Рынок (когда вообще давать сигналы)', '0 · Markt (wann überhaupt Signale)', '0 · Market (when to signal at all)'),
  desc: L('Сигнал только на живом рынке: последние 10 свечей в среднем не меньше X × обычного размера, и среди них есть большая свеча (≥ Y × обычной). И никогда CALL прямо под сопротивлением, PUT прямо над поддержкой: до уровня по ходу сделки должно быть не меньше Z средних свечей. 0 = выкл.',
    'Signal nur bei lebhaftem Markt: die letzten 10 Kerzen im Schnitt mindestens X × normal, darunter eine große (≥ Y × normal). Nie CALL direkt unter Widerstand, nie PUT direkt über Unterstützung: bis zum Level in Handelsrichtung mindestens Z Durchschnittskerzen. 0 = aus.',
    'Signal only on a lively market: the last 10 candles average at least X × normal, one of them big (≥ Y × normal). Never CALL right under resistance, never PUT right above support: at least Z average candles to the level in the trade direction. 0 = off.'),
  keys: ['mk_vol', 'mk_big', 'mk_room'] };
const GROUPS = {
  n_zone: [
    { title: L('Правило', 'Regel', 'Rule'), desc: L('CALL: поддержка M5/M15 рядом (0,5 ATR), RSI 14 был ниже 30 и вернулся, свеча рабочего ТФ (M1–M5) вверх, на M5 и M15 нет трёх больших красных подряд, до сопротивления не меньше 2 ATR, не «лесенка», выплата от 70 %. PUT — зеркально. На записанных OTC-свечах угадано 47–50 % при окупаемости около 54 % – только для демо.',
      'CALL: M5/M15-Unterstützung nah (0,5 ATR), RSI 14 war unter 30 und ist zurück, Kerze (M1–M5) aufwärts, keine drei großen roten Kerzen auf M5/M15, mindestens 2 ATR bis zum Widerstand, keine „Treppe“, Auszahlung ab 70 %. PUT gespiegelt. Auf gespeicherten OTC-Kerzen 47–50 % Treffer bei ca. 54 % Gewinnschwelle – nur Demo.',
      'CALL: M5/M15 support near (0.5 ATR), RSI 14 was below 30 and is back, candle (M1–M5) up, no three big red candles on M5/M15, at least 2 ATR to resistance, no staircase, payout from 70 %. PUT mirrored. On recorded OTC candles 47–50 % wins against about 54 % break-even – demo only.'),
      keys: ['expiry'] },
  ],
  n_preclose: [
    { title: L('Правило', 'Regel', 'Rule'), desc: L('Живой сигнал внутри свечи: за … секунд до её закрытия тело свечи уже не меньше … ATR, а откат от края не больше … %. Вход на следующую свечу по направлению. Нужен скан чаще раза в минуту (5 с). Эксперимент: секундной истории нет, проверка только на демо.', 'Live-Signal in der Kerze: … Sekunden vor dem Schluss ist der Körper schon mindestens … ATR und der Rücksetzer vom Extrem höchstens … %. Einstieg in die nächste Kerze in Bewegungsrichtung. Braucht Scan öfter als einmal pro Minute (5 s). Experiment: keine Sekunden-Historie, nur auf Demo prüfbar.', 'Live signal inside the candle: … seconds before it closes the body is already at least … ATR and the pullback from the extreme at most … %. Entry into the next candle in the move direction. Needs scanning more often than once a minute (5 s). Experiment: no second history, demo testing only.'), keys: ['expiry', 'pc_sec', 'pc_atr', 'pc_back'] },
  ],
  n_fractal: [
    { title: L('Правило', 'Regel', 'Rule'), desc: L('Фрактал = максимум (минимум) выше (ниже) двух свечей слева и справа. Сигнал при закрытии свечи, которая первой закрылась за последним фракталом за … свечей: выше — CALL, ниже — PUT. «Рано» — сигнал уже внутри свечи, как только цена прошла фрактал. Фильтр: если закрытие ушло от фрактала дальше … ATR, сигнала нет (поздно).', 'Fraktal = Hoch (Tief) über (unter) je zwei Kerzen links und rechts. Signal beim Schluss der ersten Kerze jenseits des letzten Fraktals der letzten … Kerzen: darüber CALL, darunter PUT. „Früh“: Signal schon in der Kerze, sobald der Preis das Fraktal passiert. Filter: liegt der Schluss mehr als … ATR hinter dem Fraktal, kein Signal (zu spät).', 'Fractal = a high (low) above (below) two candles on each side. Signal at the close of the first candle beyond the latest fractal of the last … candles: above CALL, below PUT. "Early": signal inside the candle as soon as price passes the fractal. Filter: if the close is more than … ATR beyond the fractal, no signal (too late).'), keys: ['expiry', 'fr_early', 'fr_lookback', 'fr_far'] },
  ],
  n_market: [
    { title: L('Правило', 'Regel', 'Rule'), desc: L('Сигнал при закрытии свечи, которая пересекла скользящую (тип и период выбираются): снизу вверх — CALL, сверху вниз — PUT, и сама скользящая последние … свечей идёт в ту же сторону. Свежесть: закрытие не дальше … ATR от линии, иначе движение уже прошло.', 'Signal beim Schluss der Kerze, die den gleitenden Durchschnitt kreuzt (Typ und Periode wählbar): nach oben CALL, nach unten PUT, und der Durchschnitt selbst läuft die letzten … Kerzen in dieselbe Richtung. Frische: Schluss höchstens … ATR von der Linie, sonst ist die Bewegung schon gelaufen.', 'Signal at the close of the candle that crosses the moving average (type and period selectable): upwards CALL, downwards PUT, and the average itself moved the same way over the last … candles. Freshness: the close at most … ATR from the line, otherwise the move has already run.'), keys: ['expiry', 'rk_ma', 'rk_period', 'rk_slope', 'rk_slope_pct', 'rk_fresh', 'rk_pierce', 'rk_st_hi', 'rk_m5', 'rk_m15'] },
  ],
  n_trend15: [
    { title: L('Правило', 'Regel', 'Rule'), desc: L('Тренд берётся с M5: EMA растёт (или падает) последние 3 свечи M5, цена по ту же сторону, ADX не меньше … и DI по направлению. Вход на таймфрейме стратегии (лучше S15): за последние … свечей цена откатила к быстрой EMA, в откате была свеча против тренда, и теперь первая свеча по тренду закрылась за EMA и за прошлой свечой, но не дальше … ATR от EMA. Экспирация 1 мин = 4 свечи S15. Секундной истории нет — проверка только на демо.', 'Trend vom M5: EMA steigt (oder fällt) über die letzten 3 M5-Kerzen, Preis auf derselben Seite, ADX mindestens … und DI in Richtung. Einstieg im Zeitrahmen der Strategie (am besten S15): in den letzten … Kerzen ist der Preis zur schnellen EMA zurückgelaufen, im Rücklauf gab es eine Gegenkerze, und jetzt schließt die erste Trendkerze jenseits der EMA und der Vorkerze, aber höchstens … ATR von der EMA. Ablauf 1 Min = 4 S15-Kerzen. Keine Sekunden-Historie – nur auf Demo prüfbar.', 'Trend from M5: the EMA rises (or falls) over the last 3 M5 candles, price on the same side, ADX at least … and DI in line. Entry on the strategy timeframe (S15 is best): within the last … candles price pulled back to the fast EMA, the pullback had a counter candle, and now the first trend candle closes beyond the EMA and the previous candle, but at most … ATR from the EMA. Expiry 1 min = 4 S15 candles. No second history – demo testing only.'), keys: ['expiry', 'tr_tf', 'tr_ma', 'tr_cross', 'tr_cross_tf', 'tr_cross_vol', 'tr_cross_flat', 'tr_confirm', 'tr_turn', 'tr_nopull', 'tr_mode_adx', 'tr_saw', 'tr_slope_pct', 'tr_fresh', 'tr_m5_ema', 'tr_adx', 'tr_ema', 'tr_pull', 'tr_ext', 'tr_buy', 'tr_sell'] },
    { title: L('Ровный тренд', 'Sauberer Trend', 'Clean trend'), desc: L('Чтобы тренд был ровным, а не хаотичным: из последних 12 свечей M5 не меньше … % закрылись по сторону тренда от EMA; и последние … отрезка по 4 свечи M5 (по 20 минут) каждый раз делают более высокий минимум (вверх) или более низкий максимум (вниз) — откат, выше, откат, выше. 0 = выкл. Уровни строгости 1–4 вверху ставят эти значения.', 'Damit der Trend sauber statt chaotisch ist: von den letzten 12 M5-Kerzen schließen mindestens … % auf der Trendseite der EMA; und die letzten … Abschnitte zu je 4 M5-Kerzen (20 Minuten) machen jedes Mal ein höheres Tief (aufwärts) bzw. tieferes Hoch (abwärts) – Rücklauf, höher, Rücklauf, höher. 0 = aus. Die Stufen 1–4 oben setzen diese Werte.', 'So the trend is clean rather than chaotic: of the last 12 M5 candles at least … % close on the trend side of the EMA; and the last … blocks of 4 M5 candles (20 minutes) each make a higher low (up) or lower high (down) – pullback, higher, pullback, higher. 0 = off. Levels 1–4 above set these values.'), keys: ['tr_side', 'tr_steps'] },
  ],
  n_serrev: [
    { title: L('Правило', 'Regel', 'Rule'), desc: L('Сигнал при закрытии свечи. Сначала не меньше … свечей подряд в одну сторону, общее движение не меньше … ATR. Потом маленькая свеча-пауза (тело меньше … от среднего тела 20 свечей). Потом свеча в обратную сторону закрылась за паузой (выше её максимума для CALL, ниже минимума для PUT) и, если включено, за быстрой EMA. Вход против серии. Проверка на истории M1: 48–50 % — только демо.', 'Signal beim Kerzenschluss. Zuerst mindestens … Kerzen in Folge in eine Richtung, Bewegung mindestens … ATR. Dann eine kleine Pausenkerze (Körper kleiner als … des Durchschnittskörpers von 20 Kerzen). Dann schließt eine Gegenkerze jenseits der Pause (über ihrem Hoch für CALL, unter ihrem Tief für PUT) und, falls an, jenseits der schnellen EMA. Einstieg gegen die Serie. Historientest M1: 48–50 % – nur Demo.', 'Signal at candle close. First at least … candles in a row one way, total move at least … ATR. Then a small pause candle (body below … of the 20-candle average body). Then an opposite candle closes beyond the pause (above its high for CALL, below its low for PUT) and, if on, beyond the fast EMA. Entry against the series. M1 history test: 48–50 % – demo only.'), keys: ['expiry', 'sr_early', 'sr_min', 'sr_move', 'sr_pause', 'sr_ema_on', 'sr_ema'] },
    { title: L('Против флэта', 'Gegen Seitwärts', 'Against flat'), desc: L('Не давать сигнал во флэте: ADX не меньше …; последние 10 свечей в среднем не меньше … × размера свечей за 100; в серии есть большая свеча (тело от … × среднего). 0 = выкл. Уровни строгости 1–4 вверху ставят эти значения. Проверка на истории M1 (28 дней): все уровни 49–52 % — фильтр убирает флэт, но выигрыш не повышает.', 'Kein Signal im Seitwärtsmarkt: ADX mindestens …; die letzten 10 Kerzen im Schnitt mindestens … × der Kerzengröße über 100; die Serie hat eine große Kerze (Körper ab … × Durchschnitt). 0 = aus. Die Stufen 1–4 oben setzen diese Werte. Historientest M1 (28 Tage): alle Stufen 49–52 % – der Filter entfernt Seitwärtsphasen, erhöht die Trefferquote aber nicht.', 'No signal in a flat market: ADX at least …; the last 10 candles average at least … × the candle size over 100; the series has a big candle (body from … × average). 0 = off. Levels 1–4 above set these values. M1 history test (28 days): all levels 49–52 % – the filter removes flat signals but does not raise the win rate.'), keys: ['sr_adx', 'sr_vol', 'sr_big'] },
  ],
  n_adxonly: [
    { title: L('Правило', 'Regel', 'Rule'), desc: L('Сигнал на закрытой свече, когда ADX пересекает уровень. Снизу вверх: вход по верхней линии DI (DI+ сверху — CALL). Сверху вниз: тренд слабеет, вход против верхней DI (DI+ сверху — PUT). Можно выбрать одно направление или оба. Больше ничего не проверяется.', 'Signal auf der geschlossenen Kerze, wenn der ADX die Schwelle kreuzt. Nach oben: Einstieg mit der oberen DI-Linie (DI+ oben = CALL). Nach unten: Trend lässt nach, Einstieg gegen die obere DI (DI+ oben = PUT). Eine Richtung oder beide wählbar. Sonst wird nichts geprüft.', 'Signal on the closed candle when ADX crosses the level. Upwards: entry with the upper DI line (DI+ on top = CALL). Downwards: the trend fades, entry against the upper DI (DI+ on top = PUT). One direction or both. Nothing else is checked.'), keys: ['expiry', 'ax_level', 'ax_period', 'ax_dir'] },
  ],
  n_impulse: [
    { title: L('Правило', 'Regel', 'Rule'), desc: L('Сигнал внутри текущей свечи: за первые … секунд цена ушла от открытия минимум на … ATR (средний размер свечи) и откатила от своего края не больше … %. Вход сразу: по направлению движения или против него (на откат). Один сигнал на свечу. Работает только при сканировании чаще раза в минуту (Настройки → интервал сканирования, лучше 5–10 с).', 'Signal in der laufenden Kerze: in den ersten … Sekunden hat sich der Preis mindestens … ATR (durchschnittliche Kerzengröße) von der Eröffnung entfernt und höchstens … % vom Extrem zurückgesetzt. Einstieg sofort: in Bewegungsrichtung oder dagegen (auf den Rücksetzer). Ein Signal je Kerze. Funktioniert nur bei Scan öfter als einmal pro Minute (Einstellungen → Scan-Intervall, besser 5–10 s).', 'Signal inside the forming candle: within the first … seconds price moved at least … ATR (average candle size) from the open and pulled back at most … % from its extreme. Entry now: with the move or against it (the pullback). One signal per candle. Works only when scanning more often than once a minute (Settings → scan interval, 5–10 s is best).'), keys: ['expiry', 'im_dir', 'im_atr', 'im_sec', 'im_back', 'im_no_otc'] },
  ],
  n_bbrsi: [
    { title: L('Правило', 'Regel', 'Rule'), desc: L('CALL: свеча закрылась ниже нижней линии Bollinger и RSI 2 ниже порога. PUT — зеркально (выше верхней, RSI 2 выше 100 − порог). Только когда ADX ниже предела (флэт); 0 = без ADX. Больше отклонение и меньше порог — строже.', 'CALL: Kerze schließt unter dem unteren Bollinger-Band und RSI 2 unter der Schwelle. PUT gespiegelt (über dem oberen, RSI 2 über 100 − Schwelle). Nur wenn ADX unter der Grenze (Seitwärts); 0 = ohne ADX. Größere Abweichung, kleinere Schwelle = strenger.', 'CALL: candle closes below the lower Bollinger band and RSI 2 is below the threshold. PUT mirrored (above the upper band, RSI 2 above 100 − threshold). Only when ADX is below the limit (flat); 0 = no ADX. Bigger deviation, smaller threshold = stricter.'), keys: ['expiry', 'bb_period', 'bb_mult', 'bb_rsi', 'bb_adx'] },
  ],
  n_sharp: [
    { title: L('Режим', 'Modus', 'Mode'), desc: L('Можно включить один блок или оба. Блоки работают независимо, у каждого свои настройки и свой ADX. Если оба дали сигнал в разные стороны — сигнала нет. Выключенный блок прячется.', 'Ein Block oder beide. Die Blöcke arbeiten unabhängig, jeder mit eigenen Einstellungen und eigenem ADX. Widersprechen sie sich, kommt kein Signal.', 'One block or both. The blocks work independently, each with its own settings and ADX. If they point opposite ways there is no signal.'), keys: ['sharp_on_trend', 'sharp_on_rev', 'sharp_expiry', 'sharp_exp_adapt', 'flat_pips'] },
    { title: L('📈 По тренду', '📈 Mit dem Trend', '📈 With the trend'), desc: L('После глубокого падения начинается сильный рост (или после сильного роста — падение). Сигнал по новому движению, пока цена не ушла далеко.', 'Nach tiefem Fall beginnt ein starker Anstieg (oder umgekehrt). Signal mit der neuen Bewegung, solange der Preis nicht weit weg ist.', 'After a deep fall a strong rise starts (or the other way). Signal with the new move while price is still close.'), keys: ['sharp_tr_deep', 'sharp_tr_opp', 'sharp_tr_atr', 'sharp_tr_new', 'sharp_tr_adx', 'sharp_tr_far', 'sharp_tr_di'] },
    { title: L('↩ На разворот', '↩ Umkehr', '↩ Reversal'), desc: L('После серии свечей ждём, когда стохастик или RSI выйдет из зоны, и даём сигнал в обратную сторону. ADX не больше — движение ослабло.', 'Nach einer Kerzenserie wird gewartet, bis Stochastik oder RSI die Zone verlässt; Signal in Gegenrichtung. ADX höchstens = Bewegung schwächer.', 'After a candle run, wait for Stochastic or RSI to leave its zone; signal the other way. ADX at most = move weakened.'), keys: ['sharp_min', 'sharp_wait', 'sharp_mirror', 'sharp_rv_adx', 'sharp_trig', 'sharp_stoch', 'sharp_low', 'sharp_high', 'sharp_k', 'sharp_ks', 'sharp_k_late', 'sharp_rsi', 'sharp_rsi_back'] },
  ],
  n_stochenv: [
    { title: L('Envelopes', 'Envelopes', 'Envelopes'), desc: L('Линии вокруг средней. Больше отклонение — строже.', 'Linien um den Durchschnitt. Größere Abweichung = strenger.', 'Lines around the average. Bigger deviation = stricter.'), keys: ['env_period', 'env_pct'] },
    { title: L('Стохастик', 'Stochastik', 'Stochastic'), desc: L('%K и зона, из которой он должен выйти. Меньше зона — строже.', '%K und die Zone, die er verlassen muss. Kleinere Zone = strenger.', '%K and the zone it must leave. Smaller zone = stricter.'), keys: ['stoch_k', 'stoch_zone'] },
  ],
  n_trendpull: [
    { title: L('Основное', 'Grundlegendes', 'Basics'), desc: L('Экспирация и направления.', 'Ablaufzeit und Richtungen.', 'Expiry and directions.'), keys: ['expiry', 'tp_buy', 'tp_sell'] },
    { title: L('Импульс и откат', 'Impuls und Rücklauf', 'Impulse and pullback'), desc: L('Какой должна быть волна и глубина отката.', 'Wie die Welle und die Rücklauftiefe sein müssen.', 'What the wave and the pullback depth must be.'), keys: ['tp_right', 'tp_imp_atr', 'tp_ema', 'tp_depth_min', 'tp_depth_max', 'tp_bars_max'] },
    { title: L('Вход и запрет позднего сигнала', 'Einstieg und Sperre später Signale', 'Entry and late-signal block'), desc: L('Насколько рано должен прийти сигнал после конца отката.', 'Wie früh das Signal nach dem Rücklauf-Ende kommen muss.', 'How early the signal must come after the pullback ends.'), keys: ['tp_first', 'tp_return_max', 'tp_room_atr', 'tp_candle_atr'] },
  ],
  n_levelrev: [
    MARKET_GROUP,
    { title: L('1 · Основное', '1 · Grundlegendes', '1 · Basics'),
      desc: L('Направления, модели и минимальная сила. Сила 5 = только самые сильные сигналы (меньше, но качественнее).',
        'Richtungen, Modelle und Mindeststärke. Stärke 5 = nur die stärksten Signale (weniger, aber besser).',
        'Directions, models and minimum strength. Strength 5 = only the strongest signals (fewer, better).'),
      keys: ['expiry', 'lr_min_strength', 'lr_buy', 'lr_sell', 'lr_model_a', 'lr_model_b'] },
    { title: L('2 · Уровни', '2 · Levels', '2 · Levels'),
      desc: L('Как ищутся поддержка и сопротивление. SD = средний размер свечи. Больше касаний = надёжнее уровни, меньше сигналов. «Близко к уровню» меньше = цена должна подойти вплотную.',
        'Wie Unterstützung und Widerstand gefunden werden. SD = durchschnittliche Kerzengröße. Mehr Berührungen = verlässlichere Levels, weniger Signale. „Nähe zum Level“ kleiner = Preis muss ganz heran.',
        'How support and resistance are found. SD = average candle size. More touches = more reliable levels, fewer signals. Smaller "near level" = price must come right up to it.'),
      keys: ['lr_sd_period', 'lr_lvl_len', 'lr_lvl_skip', 'lr_min_touches', 'lr_zone_sd', 'lr_zone_pad', 'lr_near_sd'] },
    { title: L('3 · Запреты (где не торговать)', '3 · Verbote (wo nicht handeln)', '3 · Bans (where not to trade)'),
      desc: L('Отсекают плохие места: узкий коридор между уровнями, закрытие за уровнем, флэт, нет места до противоположного уровня. Включено = строже. Чем больше числа, тем строже.',
        'Sortieren schlechte Stellen aus: enger Korridor, Schluss hinter dem Level, Seitwärtsphase, kein Platz bis zum Gegenlevel. Ein = strenger. Größere Zahlen = strenger.',
        'Drop bad spots: narrow corridor, close beyond the level, flat market, no room to the opposite level. On = stricter. Bigger numbers = stricter.'),
      keys: ['lr_use_corridor', 'lr_corridor_sd', 'lr_use_beyond', 'lr_use_flat', 'lr_flat_bars', 'lr_flat_sd', 'lr_use_space', 'lr_space_sd'] },
    { title: L('4 · Модель A — пин-бар от уровня', '4 · Modell A — Pinbar am Level', '4 · Model A — pin bar at the level'),
      desc: L('Свеча с длинной тенью, которая коснулась уровня и отбилась. Строже: тень % больше, тело % меньше, «нос» % меньше, размер больше.',
        'Kerze mit langem Docht, die das Level berührt und abprallt. Strenger: Docht % größer, Körper % kleiner, „Nase“ % kleiner, Größe größer.',
        'Candle with a long wick that touched the level and bounced. Stricter: bigger wick %, smaller body %, smaller "nose" %, bigger size.'),
      keys: ['lr_a_prior', 'lr_prior_bars', 'lr_a_touch', 'lr_a_tail', 'lr_tail_pct', 'lr_a_body', 'lr_body_pct', 'lr_a_nose', 'lr_nose_pct', 'lr_a_size', 'lr_pin_min_sd'] },
    { title: L('5 · Модель B — V-разворот', '5 · Modell B — V-Umkehr', '5 · Model B — V-reversal'),
      desc: L('Вертикальное движение в уровень, затем большая свеча в обратную сторону. Строже: больше свечей импульса, больше движение (SD), тело разворотной свечи % больше.',
        'Senkrechte Bewegung ins Level, dann große Gegenkerze. Strenger: mehr Impulskerzen, größere Bewegung (SD), größerer Körper % der Umkehrkerze.',
        'Vertical move into the level, then a big opposite candle. Stricter: more impulse candles, bigger move (SD), bigger body % of the reversal candle.'),
      keys: ['lr_b_count', 'lr_imp_min', 'lr_imp_max', 'lr_b_move', 'lr_imp_move_sd', 'lr_b_avgbody', 'lr_b_steps', 'lr_b_zone', 'lr_b_body', 'lr_vbody_pct', 'lr_b_cover'] },
    { title: L('6 · Ранний вход', '6 · Früher Einstieg', '6 · Early entry'),
      desc: L('Сигнал по модели B ещё до закрытия свечи. Раньше вход, но больше ложных сигналов. Для качества — выключить.',
        'Signal nach Modell B schon vor dem Kerzenschluss. Früherer Einstieg, aber mehr Fehlsignale. Für Qualität aus.',
        'Model B signal before the candle closes. Earlier entry, more false signals. Off for quality.'),
      keys: ['lr_b_early', 'lr_b_early_pct'] },
  ],
  n_strongtrend: [
    { title: L('1 · Основное', '1 · Grundlegendes', '1 · Basics'),
      desc: L('Вход по тренду в его начале. «Против импульса»: сигнал в обратную сторону — на откат после серии больших свечей. M5 / M15: тренд на старшем таймфрейме должен идти в ту же сторону, что и импульс на M1 (каждый можно включить или выключить).',
        'Einstieg mit dem Trend an seinem Anfang. „Gegen den Impuls“: Signal in die Gegenrichtung – auf den Rücklauf nach großen Kerzen. M5 / M15: der Trend auf dem höheren Zeitrahmen muss in dieselbe Richtung wie der M1-Impuls gehen (jeweils an/aus).',
        'Entry with the trend at its start. "Against the impulse": signal the other way – on the pullback after big candles. M5 / M15: the higher-timeframe trend must go the same way as the M1 impulse (each on/off).'),
      keys: ['expiry', 'st_buy', 'st_sell', 'st_fade', 'st_use_m5', 'st_use_m15'] },
    { title: L('2 · Сила тренда (ADX)', '2 · Trendstärke (ADX)', '2 · Trend strength (ADX)'),
      desc: L('ADX только что пробил порог (за последние N свечей) и растёт — тренд набирает силу. «ADX не выше» отсекает конец тренда, когда ADX уже очень высокий. Разрыв DI+/DI− — насколько ясно направление.',
        'ADX hat gerade die Schwelle überschritten (in den letzten N Kerzen) und steigt – der Trend wird stärker. „ADX höchstens“ schneidet das Trendende ab. Abstand DI+/DI− = wie klar die Richtung ist.',
        'ADX has just crossed the threshold (within the last N candles) and is rising. "ADX at most" cuts off the end of a trend. DI+/DI− gap = how clear the direction is.'),
      keys: ['st_adx', 'st_fresh', 'st_adx_max', 'st_di_gap'] },
    { title: L('3 · Большие свечи', '3 · Große Kerzen', '3 · Big candles'),
      desc: L('Из последних N свечей не меньше K идут по тренду с телом ≥ X × ATR; сигнальная свеча тоже большая и с плотным телом.',
        'Von den letzten N Kerzen mindestens K in Trendrichtung mit Körper ≥ X × ATR; die Signalkerze ebenfalls groß mit festem Körper.',
        'Of the last N candles at least K go the trend way with a body ≥ X × ATR; the signal candle too, with a solid body.'),
      keys: ['st_big_n', 'st_big_k', 'st_body_atr'] },
    { title: L('4 · Не опоздать', '4 · Nicht zu spät', '4 · Not too late'),
      desc: L('Не больше N трендовых свечей подряд и цена не дальше X ATR от EMA — чтобы не входить в конце движения. И не входить прямо в уровень.',
        'Höchstens N Trendkerzen in Folge und der Preis höchstens X ATR von der EMA – kein Einstieg am Ende der Bewegung. Und nicht direkt in ein Level.',
        'At most N trend candles in a row and price at most X ATR from the EMA – no entry at the end of the move. And not straight into a level.'),
      keys: ['st_max_run', 'st_ema', 'st_max_ext', 'room_check', 'room_min'] },
    { title: L('5 · Доп. индикаторы (по желанию)', '5 · Zusatz-Indikatoren (optional)', '5 · Extra indicators (optional)'),
      desc: L('Каждый включается отдельно и только подтверждает направление импульса: Vortex — VI+ выше VI− для роста; MACD — линия выше сигнальной; RSI — выше средней линии (50), «не выше» = 0 без ограничения. Готовые сочетания — в пресетах и в таблице результатов.',
        'Jeder einzeln schaltbar, bestätigt nur die Impulsrichtung: Vortex – VI+ über VI− bei Anstieg; MACD – Linie über Signal; RSI – über der Mittellinie (50), „höchstens“ 0 = ohne Grenze. Fertige Kombinationen in den Presets und der Ergebnistabelle.',
        'Each switchable, only confirms the impulse direction: Vortex – VI+ above VI− for up; MACD – line above signal; RSI – above the middle line (50), "at most" 0 = no limit. Ready combinations in the presets and the results table.'),
      keys: ['st_use_vortex', 'st_vortex_period', 'st_use_macd', 'st_macd_fast', 'st_macd_slow', 'st_macd_signal', 'st_use_rsi', 'st_rsi_period', 'st_rsi_mid', 'st_rsi_max'] },
  ],
  n_deeprev: [
    { title: L('1 · Основное', '1 · Grundlegendes', '1 · Basics'),
      desc: L('Направления, экспирация и минимальная уверенность (1–10). CALL — разворот вверх после падения; PUT — зеркально после роста (по умолчанию выкл.). Уверенность 7–8 = только лучшие сигналы.',
        'Richtungen, Ablaufzeit und Mindest-Zuversicht (1–10). CALL = Umkehr nach oben nach einem Fall; PUT = gespiegelt nach einem Anstieg (standardmäßig aus). 7–8 = nur die besten.',
        'Directions, expiry and minimum confidence (1–10). CALL = turn up after a fall; PUT = mirror after a rise (off by default). 7–8 = only the best.'),
      keys: ['expiry', 'dr_buy', 'dr_sell', 'dr_min_conf'] },
    { title: L('2 · Уровень (M15 и M5)', '2 · Level (M15 und M5)', '2 · Level (M15 and M5)'),
      desc: L('Поддержка из разворотных точек M15 и M5. Без чёткого уровня сигнала нет (это правило не выключается). Больше касаний = надёжнее уровень.',
        'Unterstützung aus Wendepunkten von M15 und M5. Ohne klares Level kein Signal (nicht abschaltbar). Mehr Berührungen = verlässlicher.',
        'Support from M15 and M5 swing points. No clear level = no signal (cannot be switched off). More touches = more reliable.'),
      keys: ['dr_touches', 'dr_zone_atr', 'dr_near_atr', 'dr_late_atr', 'dr_room'] },
    { title: L('3 · Падение и реакция (M5)', '3 · Fall und Reaktion (M5)', '3 · Fall and reaction (M5)'),
      desc: L('Перед уровнем 5+ медвежьих свечей подряд или импульс в ATR. Затем реакция: длинная нижняя тень, молот, бычье поглощение или закрытие обратно выше поддержки. Сильная медвежья свеча, закрывшаяся под уровнем, = пробой, сигнала нет.',
        'Vor dem Level 5+ rote Kerzen in Folge oder ein Impuls in ATR. Dann Reaktion: langer unterer Docht, Hammer, bullisches Engulfing oder Schluss zurück über der Unterstützung. Starke rote Kerze unter dem Level = Bruch, kein Signal.',
        'Before the level 5+ red candles in a row or an impulse in ATR. Then a reaction: long lower wick, hammer, bullish engulfing or close back above support. A strong red candle closing below = break, no signal.'),
      keys: ['dr_use_fall', 'dr_bear', 'dr_imp_atr', 'dr_use_pattern', 'dr_use_break', 'dr_break_atr'] },
    { title: L('4 · RSI 14 на M5', '4 · RSI 14 auf M5', '4 · RSI 14 on M5'),
      desc: L('RSI ниже 30 или бычья дивергенция — но не сигнал сам по себе. Нужен ещё возврат RSI выше 30 (пересечение снизу вверх).',
        'RSI unter 30 oder bullische Divergenz – aber kein Signal allein. Dazu muss RSI wieder über 30 kreuzen.',
        'RSI below 30 or bullish divergence – not a signal by itself. RSI must also cross back above 30.'),
      keys: ['dr_use_rsi', 'dr_rsi_lo', 'dr_use_cross'] },
    { title: L('5 · Когда пропускать', '5 · Wann auslassen', '5 · When to skip'),
      desc: L('Сильный нисходящий тренд M15 — только с дивергенцией. Боковик на M15 (диапазон 12 свечей меньше X ATR) — пропуск. Резкая свеча M1 (больше X средних) — пропуск. Новости — общий новостной фильтр программы.',
        'Starker Abwärtstrend M15 – nur mit Divergenz. Seitwärts auf M15 (Spanne 12 Kerzen unter X ATR) – auslassen. Heftige M1-Kerze (über X Durchschnitt) – auslassen. Nachrichten – allgemeiner Nachrichtenfilter.',
        'Strong M15 downtrend – only with divergence. Sideways M15 (12-candle range below X ATR) – skip. Violent M1 candle (above X average) – skip. News – the general news filter.'),
      keys: ['dr_use_trend', 'dr_use_flat', 'dr_flat_atr', 'dr_use_spike', 'dr_spike'] },
    { title: L('6 · Вход на M1', '6 · Einstieg auf M1', '6 · Entry on M1'),
      desc: L('Вход только когда свеча M1 закрылась выше максимума сигнальной свечи M5 или локального максимума M1.',
        'Einstieg erst, wenn eine M1-Kerze über dem Hoch der M5-Signalkerze oder dem lokalen M1-Hoch schließt.',
        'Entry only when an M1 candle closes above the M5 signal candle high or the local M1 high.'),
      keys: ['dr_use_m1'] },
  ],
  n_ma25: [
    { title: L('1 · Основное', '1 · Grundlegendes', '1 · Basics'),
      desc: L('Какие средние пересекаются, направления и экспирация.', 'Welche Durchschnitte sich kreuzen, Richtungen und Ablaufzeit.', 'Which averages cross, directions and expiry.'),
      keys: ['m25_expiry', 'm25_fast', 'm25_fast_type', 'm25_slow', 'm25_slow_type', 'm25_buy', 'm25_sell', 'm25_live'] },
    { title: L('2 · Против пилы', '2 · Gegen Sägezahn', '2 · Against the saw'),
      desc: L('Главное против «бешеного потока». «Спокойно перед»: столько свечей линии не пересекались — убирает пилу во флэте. «Сила пересечения» (ATR): быстрая линия уже ушла от медленной, а не просто коснулась. Больше = меньше сигналов, но чище.',
        'Das Wichtigste gegen die Signalflut. „Ruhe davor“: so viele Kerzen ohne Kreuzung – entfernt das Hin und Her in Seitwärtsphasen. „Stärke der Kreuzung“ (ATR): die schnelle Linie ist schon weg von der langsamen. Größer = weniger, aber sauberer.',
        'Main tool against the flood. "Calm before": that many candles without a cross – removes the saw in flat markets. "Cross strength" (ATR): the fast line is already away from the slow one. Bigger = fewer but cleaner.'),
      keys: ['m25_quiet', 'm25_gap', 'm25_vol', 'flat_pips'] },
    { title: L('3 · По тренду', '3 · Mit dem Trend', '3 · With the trend'),
      desc: L('Сигнал только по направлению большого движения: цена с правильной стороны EMA (обычно 50) и EMA смотрит туда же. ADX — сила тренда (20+ = есть тренд). 0 = выкл.',
        'Signal nur in Richtung der großen Bewegung: Preis auf der richtigen Seite der EMA (meist 50), die EMA zeigt dorthin. ADX = Trendstärke (20+ = Trend). 0 = aus.',
        'Only in the direction of the bigger move: price on the right side of the EMA (usually 50) and the EMA pointing that way. ADX = trend strength (20+ = trend). 0 = off.'),
      keys: ['m25_trend', 'min_adx', 'max_adx', 'no_countertrend'] },
    { title: L('4 · Подтверждение', '4 · Bestätigung', '4 · Confirmation'),
      desc: L('Свеча сигнала уже идёт в сторону сигнала с телом не меньше X % (40–60). RSI выше 50 для CALL / ниже 50 для PUT, но не перегрет (макс. 70) — чтобы не входить на самом конце движения.',
        'Die Signalkerze läuft schon in Signalrichtung, Körper mindestens X % (40–60). RSI über 50 für CALL / unter 50 für PUT, aber nicht überhitzt (max. 70) – kein Einstieg am Ende der Bewegung.',
        'The signal candle already moves the signal way with a body of at least X % (40–60). RSI above 50 for CALL / below 50 for PUT but not overheated (max 70) – no entry at the end of the move.'),
      keys: ['m25_body', 'm25_rsi', 'm25_rsi_max'] },
    { title: L('5 · Место до уровня', '5 · Platz bis zum Level', '5 · Room to the level'),
      desc: L('Не входить прямо в уровень: до ближайшего уровня должно быть хотя бы столько средних свечей. Больше = строже.',
        'Nicht direkt in ein Level einsteigen: bis zum nächsten Level mindestens so viele Durchschnittskerzen. Größer = strenger.',
        'No entry straight into a level: at least that many average candles of room. Bigger = stricter.'),
      keys: ['room_check', 'room_min'] },
  ],
};

const clamp = v => Math.max(1, Math.min(99, Math.round(v)));
const avgBody = (c, n, end) => { let s = 0; for (let i = end - n + 1; i <= end; i++) s += I.body(c[i]); return s / n; };
const cross = (a, b, i) => {
  if ([a[i], b[i], a[i - 1], b[i - 1]].some(v => v === null || v === undefined)) return 0;
  return a[i - 1] <= b[i - 1] && a[i] > b[i] ? 1 : a[i - 1] >= b[i - 1] && a[i] < b[i] ? -1 : 0;
};
const arr = (n, v) => Array(n).fill(v);
function sharpTrend(x, p) {
  // 17.11.2026 (user): after a deep run (>= sharp_tr_deep candles one way, >= sharp_tr_atr ATR) a new move starts the
  // other way: exactly sharp_tr_new candles, price at most sharp_tr_far ATR from the extreme. Signal with the new move.
  // Own ADX "at least" = sharp_tr_adx; sharp_tr_di also wants the ADX lines on the new side and ADX rising.
  const c = x.c, i = x.last, r = runLength(c, i), K = Number(p.sharp_tr_new) || 3;
  const ax = x.adx[i], amin = Number(p.sharp_tr_adx) || 0; if (amin && (!ax || ax.adx < amin)) return null; // own ADX: at least
  if (r.n !== K) return null;
  // Deep move (any candle colours, what matters is a big move): the last W candles before the new move, at most
  // sharp_tr_opp of them coloured the other way, from their high to the turn's low (or low to high) >= sharp_tr_atr ATR,
  // and the extreme is at the turn.
  const e = i - K, W = Number(p.sharp_tr_deep) || 6, opp = Number(p.sharp_tr_opp) || 0;
  if (e - W < 0 || I.dirOf(c[e]) !== -r.d) return null;
  let top = r.d > 0 ? -Infinity : Infinity, bot = r.d > 0 ? Infinity : -Infinity, o = 0;
  for (let j = e - W + 1; j <= e; j++) { top = r.d > 0 ? Math.max(top, c[j].high) : Math.min(top, c[j].low); if (I.dirOf(c[j]) === r.d) o++; }
  if (o > opp) return null;
  for (let j = e - W + 1; j <= i; j++) bot = r.d > 0 ? Math.min(bot, c[j].low) : Math.max(bot, c[j].high);
  let atTurn = false; for (let j = e - 2; j <= i; j++) if ((r.d > 0 ? c[j].low : c[j].high) === bot) atTurn = true;
  if (!atTurn) return null;
  const a = I.atr(c, 14)[i]; if (!(a > 0)) return null;
  const depth = Math.abs(top - bot) / a;
  if (depth < (Number(p.sharp_tr_atr) || 0)) return null;
  let ext = r.d > 0 ? Infinity : -Infinity; for (let j = i - K; j <= i; j++) ext = r.d > 0 ? Math.min(ext, c[j].low) : Math.max(ext, c[j].high);
  const far = (c[i].close - ext) * r.d / a; if (Number(p.sharp_tr_far) && far > Number(p.sharp_tr_far)) return null;
  if (p.sharp_tr_di) { const D = I.adx(c, 14), d1 = D[i], d0 = D[i - 1]; if (!d1 || !d0 || (d1.pdi - d1.mdi) * r.d <= 0 || d1.adx <= d0.adx) return null; }
  return Object.assign(sig(r.d, 75, r.d > 0
    ? L(`после падения за ${W} свечей (${depth.toFixed(1)} ATR) начался рост: ${K} зелёных`, `nach Fall über ${W} Kerzen (${depth.toFixed(1)} ATR) beginnt Anstieg: ${K} grüne`, `after a fall over ${W} candles (${depth.toFixed(1)} ATR) a rise started: ${K} green`)
    : L(`после роста за ${W} свечей (${depth.toFixed(1)} ATR) началось падение: ${K} красных`, `nach Anstieg über ${W} Kerzen (${depth.toFixed(1)} ATR) beginnt Fall: ${K} rote`, `after a rise over ${W} candles (${depth.toFixed(1)} ATR) a fall started: ${K} red`),
    p.sharp_exp_adapt ? adaptiveExpiry(x, r.d) : p.sharp_expiry), { noFlip: true, follow: true });
}
function sharpRev(x, p) {
  // "На разворот" block: series, then Stochastic/RSI leaves its zone → signal against the series. Own ADX: at most.
  { const ax = x.adx[x.last], amax = Number(p.sharp_rv_adx) || 0; if (amax && ax && ax.adx > amax) return null; }
  const min = p.sharp_min || 4;
  if (p.sharp_stoch !== false) {
    // Trigger: %K crosses the zone line on the last closed candle (from below 20 to ≥ 20 → CALL, from above 80 to ≤ 80 → PUT),
    // and a series of ≥ sharp_min candles against that direction ended within the last sharp_wait candles.
    const i = x.last, st = I.stoch(x.c, Number(p.sharp_k) || 14, Number(p.sharp_ks) || 3, 3).k;
    const lo = Number(p.sharp_low) || 20, hi = Number(p.sharp_high) || 80, k0 = st[i - 1], k1 = st[i];
    if (k0 === null || k1 === null) return null;
    const trig = p.sharp_trig || 'STOCH';
    let dir = trig === 'RSI' ? 0 : k0 < lo && k1 >= lo ? 1 : k0 > hi && k1 <= hi ? -1 : 0, byRsi = false;
    if (!dir && trig !== 'STOCH') {
      const rc = x.rsi(14), r0 = rc[i - 1], r1 = rc[i];
      if (r0 != null && r1 != null) { dir = r0 < lo && r1 >= lo ? 1 : r0 > hi && r1 <= hi ? -1 : 0; byRsi = !!dir; }
    }
    if (!dir || (!p.sharp_mirror && dir < 0)) return null;
    let best = 0;
    for (let j = i; j >= Math.max(1, i - (Number(p.sharp_wait) || 10)); j--) {
      const r = runLength(x.c, j); if (r.d === -dir && r.n > best) best = r.n;
    }
    if (best < min) return null;
    // Not late (user, 07.11.2026): %K at most sharp_k_late points past its line, RSI at most sharp_rsi_back points off its
    // extreme of the last sharp_wait candles. 0 = off.
    const kLate = Number(p.sharp_k_late) || 0, rBack = Number(p.sharp_rsi_back) || 0;
    if (kLate && !byRsi && (dir > 0 ? k1 - lo : hi - k1) > kLate) return null;
    if (rBack) {
      const rs = x.rsi(14); let ext = rs[i];
      for (let j = i; j >= Math.max(1, i - (Number(p.sharp_wait) || 10)); j--) if (rs[j] != null) ext = dir > 0 ? Math.min(ext, rs[j]) : Math.max(ext, rs[j]);
      if (rs[i] == null || Math.abs(rs[i] - ext) > rBack) return null;
    }
    if (p.sharp_rsi) { const r = x.rsi(14)[i]; if (dir > 0 ? r > 45 : r < 55) return null; }
    const res = Object.assign(sig(dir, 70 + (best - min) * 8, dir > 0
      ? L(`${best} красных свечей, стохастик вышел вверх из зоны ${lo}`, `${best} rote Kerzen, Stochastik verlässt die ${lo}-Zone nach oben`, `${best} red candles, Stochastic turned up out of the ${lo} zone`)
      : L(`${best} зелёных свечей, стохастик вышел вниз из зоны ${hi}`, `${best} grüne Kerzen, Stochastik verlässt die ${hi}-Zone nach unten`, `${best} green candles, Stochastic turned down out of the ${hi} zone`), p.sharp_exp_adapt ? adaptiveExpiry(x, dir) : p.sharp_expiry), { noFlip: true });
    if (byRsi) res.reason = { ru: res.reason.ru.replace('стохастик', 'RSI'), de: res.reason.de.replace('Stochastik', 'RSI'), en: res.reason.en.replace('Stochastic', 'RSI') };
    return res;
  }
  const { d, n } = runLength(x.c, x.last);
  if (n < min || (!p.sharp_mirror && d > 0)) return null;
  if (p.sharp_rsi) { const r = x.rsi(14)[x.last]; if (d < 0 ? r > 35 : r < 65) return null; }
  return sig(-d, 70 + (n - min) * 8, d < 0
    ? L(`${n} красных свечей подряд`, `${n} rote Kerzen in Folge`, `${n} red candles in a row`)
    : L(`${n} зелёных свечей подряд`, `${n} grüne Kerzen in Folge`, `${n} green candles in a row`), p.sharp_expiry);
}
function runLength(c, end) {
  const d = I.dirOf(c[end]); if (!d) return { d: 0, n: 0 };
  let n = 0; while (end - n >= 0 && I.dirOf(c[end - n]) === d) n++;
  return { d, n };
}
const sig = (dir, strength, reason, expiry) => ({ dir, strength, reason, expiry });
const SCR = require('./screener'), SCRMA_LAST = new Map(); // n_scrma (02.12.2026): last direction per pair, to fire once
// Result of a Telegram-bot strategy → signal (entry/bar: entry "now" inside the candle, one signal per candle).
const botSig = r => {
  if (!r || !r.dir) return null;
  const out = sig(r.dir, 75, L(r.reason, r.reason, r.reason), r.expiry);
  if (r.entry) out.entry = r.entry;
  if (r.bar !== undefined) out.bar = r.bar;
  return out;
};
// Which candles a strategy gets: 'legacy' as before; 'closed' only closed candles (once per candle);
// 'live' only with the forming candle; 'both' before the close (live) plus a fallback right after it.
// Adaptive expiry (user, 07.11.2026), in seconds: volatility = ATR 14 / its average of 50 candles gives 2, 3 or 5 candles;
// a level ahead closer than 1, 2 or 3 average candles cuts it to 1, 2 or 3. Thresholds are guesses.
function adaptiveExpiry(x, dir) {
  const i = x.last, tf = (x.tfMin || 1) * 60; let sum = 0, n = 0;
  for (let j = i - 49; j <= i; j++) if (x.atr[j] > 0) { sum += x.atr[j]; n++; }
  const vol = n && x.atr[i] > 0 ? x.atr[i] / (sum / n) : 1;
  let bars = vol < 0.85 ? 2 : vol < 1.25 ? 3 : 5;
  const room = roomAhead(x.c, i, dir).dist;
  if (room < 1) bars = 1; else if (room < 2) bars = Math.min(bars, 2); else if (room < 3) bars = Math.min(bars, 3);
  return bars * tf;
}
// Mini M5 chart for the signal card (user 08.11.2026): last 24 M5 candles built from the strategy's candles, the last one may be unfinished.
function m5Mini(x) {
  const c = x.c, n = c.length; if (n < 2) return undefined;
  const step = c[n - 1].time - c[n - 2].time; if (!(step > 0) || step > 300) return undefined; // S… names give a wrong tfMin, so use the spacing
  const m5 = (step === 300 ? c : I.resample(c, 5, true)).slice(-24);
  return m5.length >= 6 ? m5.map(k => [k.open, k.high, k.low, k.close]) : undefined;
}
function liveMode(name, settings) {
  const p = paramsFor(name, settings);
  // 02.11.2026: the lines must really have crossed on the closed candle; the early tick-based signal is optional (m25_live).
  if (LAB.STRAT[name]) return /^candle_bot/.test(name) ? 'live' : 'closed';
  if (name === 'n_scrma' || name === 'n_zone') return 'closed';
  if (name === 'n_impulse') return 'live';
  if (name === 'n_adxonly' || name === 'n_serrev' || name === 'n_trend15' || name === 'n_market') return 'closed';
  if (name === 'n_preclose') return 'live';
  if (name === 'n_run') return 'closed';
  if (name === 'n_pin') return p.pn_early_on !== false && Number(p.pn_early) > 0 ? 'both' : 'closed';
  if (name === 'n_tweezer') return Number(p.tw_early) > 0 ? 'both' : 'closed';
  if (name === 'n_spike5') return Number(p.sp_early) > 0 ? 'both' : 'closed';
  if (name === 'n_fractal') return p.fr_early ? 'both' : 'closed';
  if (name === 'n_ma25') return p.m25_live ? 'live' : 'closed';
  if (name === 'n_sharp' && (settings.strat_presets?.n_sharp || []).length) return 'legacy'; // profiles use the Stochastic rule, not the bot logic
  if (name === 'n_sharp' && p.bot) return 'both';
  // Only the last fully closed candle counts – unless the early V-reversal is on (then also inside the forming candle).
  if (name === 'n_levelrev') return p.lr_b_early ? 'both' : 'closed';
  if (name === 'n_deeprev' || name === 'n_strongtrend' || name === 'n_trendpull' || name === 'n_levelstoch' || name === 'n_lsweather' || name === 'n_bbrsi') return 'closed';
  return 'legacy';
}

function ctx(c) {
  const close = c.map(k => k.close), memo = {};
  const m = (key, f) => (memo[key] ??= f());
  return {
    c, close, last: c.length - 1,
    atr: m('atr', () => I.atr(c, 14)), adx: m('adx', () => I.adx(c, 14)),
    rsi: n => m('rsi' + n, () => I.rsi(close, n)),
    ema: n => m('ema' + n, () => I.ema(close, n)),
    sma: n => m('sma' + n, () => I.sma(close, n)),
    stoch: (k, d, s) => m(`st${k}-${d}-${s}`, () => I.stoch(c, k, s, d)),
    psar: (s, x) => m(`ps${s}-${x}`, () => I.psar(c, s, x)),
  };
}

// Levels from swing points (2 candles on each side) of the given candles, clustered into zones of width zw.
function swingZones(cands, side, zw, skipLast) {
  const pts = [];
  for (let j = 2; j < cands.length - 2 - skipLast; j++) {
    const v = side > 0 ? cands[j].high : cands[j].low;
    let ok = true; for (let q = j - 2; q <= j + 2; q++) if (q !== j && (side > 0 ? cands[q].high > v : cands[q].low < v)) ok = false;
    if (ok) pts.push(v);
  }
  pts.sort((a, b) => a - b);
  const out = [];
  for (const v of pts) { const z = out[out.length - 1]; if (z && v - z.lo <= zw) { z.hi = v; z.n++; } else out.push({ lo: v, hi: v, n: 1 }); }
  return out;
}

// One direction of n_deeprev: dir 1 = CALL after a fall into support, −1 = PUT after a rise into resistance (mirror).
// Returns a signal, or { why } with the first rule that failed.
function deepRev(m1, m5, m15, p, dir, on) {
  const ru = dir > 0, i5 = m5.length - 1, k5 = m5[i5];
  const atr5 = I.atr(m5, 14)[i5], atr15 = I.atr(m15, 14)[m15.length - 1];
  if (!(atr5 > 0) || !(atr15 > 0)) return { why: 'ATR' };
  const lowOf = k => ru ? k.low : k.high, ext = (a, b) => ru ? Math.min(a, b) : Math.max(a, b);
  const beyond = (a, b) => ru ? a < b : a > b; // a is further in the fall direction than b
  // 1. Level: swing points of M15 (whole history) and M5 (not the last 8 candles – the level must already exist).
  const zw = (Number(p.dr_zone_atr) || 0.5) * atr5, side = ru ? -1 : 1;
  const zones = swingZones(m15, side, zw, 0).concat(swingZones(m5, side, zw, 8))
    .sort((a, b) => a.lo - b.lo).reduce((acc, z) => { const l = acc[acc.length - 1]; if (l && z.lo - l.hi <= zw) { l.hi = Math.max(l.hi, z.hi); l.n += z.n; } else acc.push({ ...z }); return acc; }, [])
    .filter(z => z.n >= (Number(p.dr_touches) || 2));
  let tip = lowOf(m5[i5]); for (let j = i5 - 3; j < i5; j++) tip = ext(tip, lowOf(m5[j]));
  const near = (Number(p.dr_near_atr) || 0.7) * atr5;
  const lvl = zones.map(z => ({ ...z, d: ru ? tip - z.hi : z.lo - tip })).filter(z => z.d <= near && z.d >= -3 * zw).sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0];
  if (!lvl) return { why: 'нет чёткого уровня рядом' };
  const Lv = ru ? lvl.hi : lvl.lo, Lfar = ru ? lvl.lo : lvl.hi;
  // 2. The fall: ≥ dr_bear opposite candles in a row on M5 before the reaction, or an impulse of ≥ dr_imp_atr × ATR.
  let rb = i5; // reaction candle: the last closed M5, or the one before it
  if (I.dirOf(m5[i5]) !== dir && I.dirOf(m5[i5 - 1]) === dir) rb = i5 - 1;
  let n = 0; for (let j = rb - 1; j > 0 && I.dirOf(m5[j]) === -dir; j--) n++;
  let top = -Infinity * dir; for (let j = Math.max(0, rb - 10); j < rb; j++) top = ru ? Math.max(top, m5[j].high) : Math.min(top, m5[j].low);
  const move = Math.abs(top - tip) / atr5;
  const fallOk = n >= (Number(p.dr_bear) || 5) || move >= (Number(p.dr_imp_atr) || 3);
  if (on('dr_use_fall') && !fallOk) return { why: `падение слабое (${n} св., ${move.toFixed(1)} ATR)` };
  // 3. Reaction on M5: long wick, hammer, engulfing, or close back past the level.
  const rc = m5[rb], pv = m5[rb - 1], rr = rc.high - rc.low, bd = Math.abs(rc.close - rc.open);
  const wick = ru ? Math.min(rc.open, rc.close) - rc.low : rc.high - Math.max(rc.open, rc.close);
  const nose = ru ? rc.high - Math.max(rc.open, rc.close) : Math.min(rc.open, rc.close) - rc.low;
  const pats = [];
  if (rr > 0 && wick >= 0.5 * rr) pats.push(ru ? 'длинная нижняя тень' : 'длинная верхняя тень');
  if (rr > 0 && wick >= 2 * bd && nose <= Math.max(bd, 0.15 * rr)) pats.push(ru ? 'молот' : 'падающая звезда');
  if (I.dirOf(rc) === dir && I.dirOf(pv) === -dir && (ru ? rc.close >= pv.open && rc.open <= pv.close : rc.close <= pv.open && rc.open >= pv.close)) pats.push(ru ? 'бычье поглощение' : 'медвежье поглощение');
  if (beyond(lowOf(rc), Lfar) && !beyond(rc.close, Lv)) pats.push(ru ? 'закрытие обратно выше поддержки' : 'закрытие обратно ниже сопротивления');
  if (on('dr_use_pattern') && !pats.length) return { why: 'нет реакции цены на M5' };
  // 7. Broken level: the last closed M5 is still beyond the level after a strong candle.
  if (on('dr_use_break')) for (let j = i5 - 2; j <= i5; j++) {
    const k = m5[j];
    if (I.dirOf(k) === -dir && Math.abs(k.close - k.open) >= (Number(p.dr_break_atr) || 1.2) * atr5 && beyond(k.close, Lfar) && beyond(m5[i5].close, Lfar))
      return { why: 'уровень пробит сильной свечой' };
  }
  // 4–5. RSI 14 on M5: below 30 (above 70) or divergence, and crossing 30 (70) back.
  const rs = I.rsi(m5.map(k => k.close), 14), lo = Number(p.dr_rsi_lo) || 30, lvlR = ru ? lo : 100 - lo;
  let rmin = ru ? 100 : 0; for (let j = Math.max(0, rb - 6); j <= i5; j++) if (rs[j] != null) rmin = ru ? Math.min(rmin, rs[j]) : Math.max(rmin, rs[j]);
  const rsiExt = ru ? rmin < lvlR : rmin > lvlR;
  // Divergence: the newest extreme (last 4 candles) beyond the previous one (6–24 candles back), RSI not.
  let j2 = i5; for (let j = i5 - 3; j <= i5; j++) if (beyond(lowOf(m5[j]), lowOf(m5[j2]))) j2 = j;
  let j1 = -1; for (let j = Math.max(1, i5 - 24); j <= i5 - 6; j++) if (j1 < 0 || beyond(lowOf(m5[j]), lowOf(m5[j1]))) j1 = j;
  const div = j1 > 0 && rs[j1] != null && rs[j2] != null && beyond(lowOf(m5[j2]), lowOf(m5[j1])) && (ru ? rs[j2] > rs[j1] + 2 : rs[j2] < rs[j1] - 2);
  if (on('dr_use_rsi') && !rsiExt && !div) return { why: `RSI ${rmin.toFixed(0)} без зоны и без дивергенции` };
  let cross = false; for (let j = Math.max(1, i5 - 2); j <= i5; j++) if (rs[j - 1] != null && (ru ? rs[j - 1] < lvlR && rs[j] >= lvlR : rs[j - 1] > lvlR && rs[j] <= lvlR)) cross = true;
  if (on('dr_use_cross') && !cross) return { why: `RSI ещё не пересёк ${lvlR} обратно` };
  // 8. Strong M15 trend against the trade: only with divergence as extra confirmation.
  const c15 = m15.map(k => k.close), e20 = I.ema(c15, 20), e50 = I.ema(c15, 50), q = m15.length - 1;
  const slope = (e20[q] - e20[q - 3]) / atr15;
  const strongTrend = e50[q] != null && (ru ? c15[q] < e50[q] && slope < -0.3 : c15[q] > e50[q] && slope > 0.3);
  if (on('dr_use_trend') && strongTrend && !div) return { why: 'сильный тренд M15 против сделки, нет дивергенции' };
  // 9. Sideways market on M15 / sharp move on M1.
  let fh = -Infinity, fl = Infinity; for (let j = q - 11; j <= q; j++) { fh = Math.max(fh, m15[j].high); fl = Math.min(fl, m15[j].low); }
  if (on('dr_use_flat') && fh - fl < (Number(p.dr_flat_atr) || 3) * atr15) return { why: 'боковик на M15' };
  const i1 = m1.length - 1; let a1 = 0; for (let j = i1 - 20; j < i1; j++) a1 += m1[j].high - m1[j].low; a1 /= 20;
  if (on('dr_use_spike') && m1[i1].high - m1[i1].low > (Number(p.dr_spike) || 3) * a1) return { why: 'резкое движение на M1' };
  // 6. M1 entry: the close breaks the reaction candle's high (low) or the last local M1 high (low), freshly.
  let loc = ru ? -Infinity : Infinity; for (let j = i1 - 4; j < i1; j++) loc = ru ? Math.max(loc, m1[j].high) : Math.min(loc, m1[j].low);
  const trig = ru ? Math.min(rc.high, loc) : Math.max(rc.low, loc);
  const m1ok = ru ? m1[i1].close > trig && m1[i1 - 1].close <= trig : m1[i1].close < trig && m1[i1 - 1].close >= trig;
  if (on('dr_use_m1') && !m1ok) return { why: 'нет пробоя на M1' };
  // 17.11.2026 (user: "not a reversal but the end of the move, it is at support"): the level is found by the extreme of the
  // last 4 M5 candles, so the price may already have left it. Not late: the current price at most dr_late_atr M5-ATR from
  // the level; room: at least dr_room average M1 candles to the next level ahead (no PUT into support). 0 = off.
  const late = (ru ? m1[i1].close - Lv : Lv - m1[i1].close) / atr5, room = roomAhead(m1, i1, dir).dist;
  if (Number(p.dr_late_atr) && late > Number(p.dr_late_atr)) return { why: `поздно: цена ушла от уровня на ${late.toFixed(1)} ATR` };
  if (Number(p.dr_room) && room < Number(p.dr_room)) return { why: `впереди ${ru ? 'сопротивление' : 'поддержка'} близко` };
  // Confidence 1–10.
  let conf = 5 + (div ? 1 : 0) + (rsiExt && (ru ? rmin < lvlR - 5 : rmin > lvlR + 5) ? 1 : 0) + (lvl.n >= 3 ? 1 : 0)
    + (pats.some(t => /поглощение/.test(t)) ? 1 : 0) + (!strongTrend ? 1 : 0) - (pats.length ? 0 : 2) - (m1ok ? 0 : 2);
  conf = Math.max(1, Math.min(10, conf));
  if (conf < (Number(p.dr_min_conf) || 0)) return { why: `уверенность ${conf}/10 ниже порога` };
  const dec = Math.max(2, -Math.floor(Math.log10(atr5)) + 2);
  const lines = [
    `${ru ? 'CALL ↑' : 'PUT ↓'} · уверенность ${conf}/10 · анализ M15/M5, вход M1`,
    `${ru ? 'поддержка' : 'сопротивление'} ${lvl.lo.toFixed(dec)}–${lvl.hi.toFixed(dec)} (${lvl.n} касания)`,
    `${ru ? 'медвежьих' : 'бычьих'} свечей подряд: ${n}, ход ${move.toFixed(1)} ATR`,
    `RSI M5 ${rs[i5] != null ? rs[i5].toFixed(0) : '–'} (экстремум ${rmin.toFixed(0)}), пересёк ${lvlR}: ${cross ? 'да' : 'нет'}, дивергенция: ${div ? 'есть' : 'нет'}`,
    `паттерн: ${pats.join(', ') || 'нет'}`,
    `M1: ${m1ok ? 'пробой ' + trig.toFixed(dec) : 'пробоя нет'}`,
    `тренд M15: ${strongTrend ? 'сильный против сделки' : 'не мешает'}`,
    'не гарантия · проверяйте на демо',
  ];
  const txt = lines.join(' · ');
  const s = sig(dir, conf * 10, L(txt, txt, txt), Number(p.expiry) || 180);
  s.bar = rc.time; // one signal per M5 reaction candle
  s.drLate = +late.toFixed(2); s.drRoom = Number.isFinite(room) ? +room.toFixed(2) : 99; // for tests
  return s;
}

// ---------- 19.11.2026: server clock, n_run, n_pin ----------
// PC clock may differ from PocketOption (seen 6 s): the engine sets the offset from the last ticks (±60 s).
const CLOCK = { off: 0 };
const setClockOffset = ms => { CLOCK.off = Number(ms) || 0; };
const serverNow = () => (Date.now() + CLOCK.off) / 1000;
const dirK = k => k.close > k.open ? 1 : k.close < k.open ? -1 : 0;
const bodyK = k => Math.abs(k.close - k.open);
const runLen = (c, e) => { const d = dirK(c[e]); if (!d) return 0; let n = 0; for (let j = e; j >= 0 && dirK(c[j]) === d; j--) n++; return n; };
// Closed candles of the mode's TF. M5/M15 only at the close of that TF's candle; history of the higher TF if it has ≥ 30
// candles and its last candle matches, else resampled from M1. null = not this minute / too little.
function modeCandles(x, tf) {
  const m1 = x.c, pm = parseInt(String(tf || 'M1').slice(1), 10) || 1;
  if (!m1 || m1.length < 40) return null;
  if (pm === 1) return m1;
  const lastT = m1[m1.length - 1].time;
  if ((lastT + 60) % (pm * 60) !== 0) return null;
  const want = lastT + 60 - pm * 60, h = x.ctx && x.ctx['M' + pm];
  if (h && h.length >= 30 && h[h.length - 1].time === want) return h;
  const r = I.resample(m1, pm, false);
  return r.length && r[r.length - 1].time === want ? r : null;
}
// Distance from close[i] to the nearest swing point against the signal (2 candles each side, last 120), in ATR; null = none.
function roomPivot(c, i, d, a) {
  let best = null;
  for (let j = Math.max(2, i - 120); j <= i - 3; j++) {
    const v = d > 0 ? c[j].high : c[j].low; let ok = true;
    for (let q = j - 2; q <= j + 2; q++) if (q !== j && (d > 0 ? c[q].high >= v : c[q].low <= v)) { ok = false; break; }
    if (!ok || (v - c[i].close) * d <= 0) continue;
    const dist = Math.abs(v - c[i].close) / a; if (best == null || dist < best) best = dist;
  }
  return best;
}
// EMA cross A candles ago (A = 0: on this candle). With A > 0 every candle after the cross has the signal's colour and the
// EMAs did not cross back (user 19.11.2026: "two candles after the cross").
const emaCrossAt = (c, i, d, f, s, A = 0) => {
  const cl = c.map(k => k.close), ef = I.ema(cl, f), es = I.ema(cl, s), j = i - A;
  if (j < 1 || ef[j - 1] == null || es[j - 1] == null) return false;
  if (!((ef[j - 1] - es[j - 1]) * d <= 0 && (ef[j] - es[j]) * d > 0)) return false;
  for (let q = j + 1; q <= i; q++) if ((ef[q] - es[q]) * d <= 0 || dirK(c[q]) !== d) return false;
  return true;
};
function runTail(c, i, d, a, di) {
  const room = roomPivot(c, i, d, a);
  const rs = (room == null || room >= 4 ? 1.5 : room) * 60 + (di > 0 ? 40 : di < 0 ? -40 : 0);
  const z = room == null ? L(' · зоны рядом нет', ' · keine Zone in der Nähe', ' · no zone nearby')
    : L(` · до ${d > 0 ? 'сопротивления' : 'поддержки'} ${room.toFixed(1)} ATR`, ` · bis ${d > 0 ? 'Widerstand' : 'Unterstützung'} ${room.toFixed(1)} ATR`, ` · to ${d > 0 ? 'resistance' : 'support'} ${room.toFixed(1)} ATR`);
  const dt = di > 0 ? L(', DI по сигналу', ', DI mit dem Signal', ', DI with the signal') : di < 0 ? L(', DI против', ', DI dagegen', ', DI against') : L('', '', '');
  return { room, rs, z, dt };
}
const joinL3 = (...xs) => L(xs.map(v => v.ru).join(''), xs.map(v => v.de).join(''), xs.map(v => v.en).join(''));
const diOf = (c, i, d) => { const ad = I.adx(c, 14)[i]; return ad ? { adx: ad.adx, di: (ad.pdi - ad.mdi) * d > 0 ? 1 : (ad.pdi - ad.mdi) * d < 0 ? -1 : 0 } : { adx: 0, di: 0 }; };
function runSig(d, c, i, a, base, di, exp) {
  const t = runTail(c, i, d, a, di);
  const s = sig(d, Math.max(1, Math.min(99, Math.round(t.rs / 1.4))), joinL3(base, t.z, t.dt), exp);
  return Object.assign(s, { noFlip: true, bar: c[i].time, roomScore: t.rs, room: t.room });
}
const colRu = (d, n) => d > 0 ? (n === 1 ? 'зелёная' : n < 5 ? 'зелёных' : 'зелёных') : (n === 1 ? 'красная' : 'красных');
function runSeries(x, p) {
  // 20.11.2026 (user): with the EMA cross on, the cross is the trigger; the series is only a filter and can be switched off
  // (rs_series) – then the cross works alone (direction = cross direction; body filter belongs to the series and is skipped).
  const c = modeCandles(x, p.rs_tf); if (!c) return null;
  const i = c.length - 1, a = I.atr(c, 14)[i]; if (!(a > 0)) return null;
  const cross = !!p.rs_cross, ser = p.rs_m_run !== false && (!cross || p.rs_series !== false); // series switched off = the cross alone
  const F = Number(p.rs_cross_fast) || 5, Sl = Number(p.rs_cross_slow) || 21;
  const A = Math.max(0, Math.round(Number(p.rs_cross_after) || 0));
  let d = dirK(c[i]);
  if (!ser) d = emaCrossAt(c, i, 1, F, Sl, A) ? 1 : emaCrossAt(c, i, -1, F, Sl, A) ? -1 : 0;
  if (!d) return null;
  if (d > 0 ? p.rs_buy === false : p.rs_sell === false) return null;
  // 20.11.2026 (user): only with the M5 trend – EMA 21 of the closed M5 candles must go the signal's way (last 2 candles).
  { const m5 = x.ctx && x.ctx.M5 && x.ctx.M5.length >= 30 ? x.ctx.M5 : I.resample(x.c, 5, false);
    if (!m5 || m5.length < 25) return null; const e5 = I.ema(m5.map(k => k.close), 21), z = e5.length - 1;
    if (e5[z - 2] == null || (e5[z] - e5[z - 2]) * d <= 0) return null; }
  const N = Math.max(2, Number(p.rs_min) || 4), rl = runLen(c, i);
  if (ser && (cross ? rl < N : rl !== N)) return null;
  if (cross && ser && !emaCrossAt(c, i, d, F, Sl, A)) return null;
  let mb = Infinity;
  if (ser) { for (let j = i - rl + 1; j <= i; j++) mb = Math.min(mb, bodyK(c[j])); if (mb / a < (Number(p.rs_atr) || 0)) return null; }
  const g = diOf(c, i, d);
  if (p.rs_adx_on !== false && g.di <= 0) return null;
  if (Number(p.rs_adx_min) > 0 && g.adx < Number(p.rs_adx_min)) return null;
  const room = roomPivot(c, i, d, a);
  if (Number(p.rs_room) > 0 && room != null && room < Number(p.rs_room)) return null;
  const TF = p.rs_tf || 'M1', w = d > 0 ? 'вверх' : 'вниз', ago = A ? ` ${A} свечи назад` : '';
  const xr = `EMA ${F} пересекла EMA ${Sl} ${w}${ago}`, xd = `EMA ${F} kreuzt EMA ${Sl} ${d > 0 ? 'nach oben' : 'nach unten'}`, xe = `EMA ${F} crossed EMA ${Sl} ${d > 0 ? 'up' : 'down'}`;
  const base = !ser
    ? L(`${xr} на ${TF} → ${d > 0 ? 'рост' : 'падение'}`, `${xd} auf ${TF} → ${d > 0 ? 'Anstieg' : 'Fall'}`, `${xe} on ${TF} → ${d > 0 ? 'rise' : 'fall'}`)
    : L(`серия: ${rl} ${colRu(d, rl)} свечи ${TF} подряд, каждая от ${(mb / a).toFixed(1)} ATR${cross ? `, ${xr}` : ''} → ${d > 0 ? 'рост' : 'падение'} по тренду`,
      `Serie: ${rl} ${d > 0 ? 'grüne' : 'rote'} ${TF}-Kerzen in Folge, jede ab ${(mb / a).toFixed(1)} ATR${cross ? `, ${xd}` : ''} → ${d > 0 ? 'Anstieg' : 'Fall'} mit dem Trend`,
      `series: ${rl} ${d > 0 ? 'green' : 'red'} ${TF} candles in a row, each from ${(mb / a).toFixed(1)} ATR${cross ? `, ${xe}` : ''} → ${d > 0 ? 'rise' : 'fall'} with the trend`);
  return runSig(d, c, i, a, base, g.di, Number(p.expiry) || 120);
}
function runZone(x, p) {
  const c = modeCandles(x, p.rs_z_tf || 'M5'); if (!c) return null;
  const i = c.length - 1, d = dirK(c[i]), a = I.atr(c, 14)[i]; if (!d || !(a > 0)) return null;
  if (d > 0 ? p.rs_z_buy === false : p.rs_z_sell === false) return null;
  const n = Math.max(1, Number(p.rs_z_n) || 2); if (runLen(c, i) !== n) return null;
  const s0 = i - n + 1; if (s0 < 10) return null;
  const zw = (Number(p.rs_z_width) || 0.5) * a, gap = Math.max(1, Number(p.rs_z_gap) || 5), need = Math.max(2, Number(p.rs_z_touch) || 2);
  const pts = [];
  for (let j = 2; j <= s0 - 3; j++) {
    const v = d > 0 ? c[j].low : c[j].high; let ok = true;
    for (let q = j - 2; q <= j + 2; q++) if (q !== j && (d > 0 ? c[q].low < v : c[q].high > v)) { ok = false; break; }
    if (ok) pts.push({ v, j });
  }
  pts.sort((u, w) => u.v - w.v);
  const zones = [];
  for (const pt of pts) {
    const z = zones[zones.length - 1];
    if (z && pt.v - z.lo <= zw) { if (z.js.every(j => Math.abs(j - pt.j) >= gap)) { z.hi = Math.max(z.hi, pt.v); z.js.push(pt.j); } }
    else zones.push({ lo: pt.v, hi: pt.v, js: [pt.j] });
  }
  const ext = d > 0 ? Math.min(c[s0].low, c[s0 - 1].low) : Math.max(c[s0].high, c[s0 - 1].high);
  const z = zones.find(z => z.js.length >= need && ext >= z.lo - zw && ext <= z.hi + zw); if (!z) return null;
  const TF = p.rs_z_tf || 'M5';
  const base = L(`от зоны ${d > 0 ? 'поддержки' : 'сопротивления'} ${TF} (${z.js.length} касаний): ${n} ${d > 0 ? 'зелёных' : 'красных'} свечи подряд`,
    `von der ${d > 0 ? 'Unterstützungs' : 'Widerstands'}zone ${TF} (${z.js.length} Berührungen): ${n} ${d > 0 ? 'grüne' : 'rote'} Kerzen in Folge`,
    `from the ${TF} ${d > 0 ? 'support' : 'resistance'} zone (${z.js.length} touches): ${n} ${d > 0 ? 'green' : 'red'} candles in a row`);
  return runSig(d, c, i, a, base, diOf(c, i, d).di, Number(p.rs_z_exp) || 120);
}
function runPull(x, p) {
  const c = modeCandles(x, p.rs_p_tf || 'M5'); if (!c) return null;
  const i = c.length - 1, d = dirK(c[i]), a = I.atr(c, 14)[i]; if (!d || !(a > 0)) return null;
  if (d > 0 ? p.rs_p_buy === false : p.rs_p_sell === false) return null;
  let k = 0; for (let j = i - 1; j >= 0 && dirK(c[j]) === -d; j--) k++;
  if (k < 1 || k > Math.max(1, Number(p.rs_p_max) || 2)) return null;
  const e = i - 1 - k; if (e < 5 || dirK(c[e]) !== d) return null;
  const t = runLen(c, e); if (t < Math.max(1, Number(p.rs_p_trend) || 3)) return null;
  const mv = Math.abs(c[e].close - c[e - t + 1].open); if (!(mv > 0)) return null;
  let far = 0; for (let j = e + 1; j < i; j++) far = Math.max(far, d > 0 ? c[e].close - c[j].low : c[j].high - c[e].close);
  const depth = far / mv * 100; if (depth > (Number(p.rs_p_depth) || 50)) return null;
  const g = diOf(c, i, d);
  if (p.rs_p_di !== false && g.di <= 0) return null;
  if (Number(p.rs_p_adx) > 0 && g.adx < Number(p.rs_p_adx)) return null;
  const TF = p.rs_p_tf || 'M5';
  const base = L(`откат по тренду ${TF}: ${t} свечей ${d > 0 ? 'вверх' : 'вниз'}, откат ${k} свечи на ${depth.toFixed(0)} %, свеча продолжения`,
    `Rücklauf im Trend ${TF}: ${t} Kerzen ${d > 0 ? 'aufwärts' : 'abwärts'}, Rücklauf ${k} Kerzen um ${depth.toFixed(0)} %, Fortsetzungskerze`,
    `pullback in the ${TF} trend: ${t} candles ${d > 0 ? 'up' : 'down'}, pullback of ${k} candles by ${depth.toFixed(0)} %, continuation candle`);
  return runSig(d, c, i, a, base, g.di, Number(p.rs_p_exp) || 120);
}
// Pin bar check: candle q as the stop candle after an impulse of the colour of q−1.
function pinAt(c, a, q, p) {
  if (q < 2) return null;
  const D = dirK(c[q - 1]); if (!D) return null;
  let s0 = q - 1; while (s0 > 0 && dirK(c[s0 - 1]) === D) s0--;
  const n = q - s0; if (n < Math.max(1, Number(p.pn_imp_n) || 3) || s0 < 20) return null;
  const av = a[s0 - 1]; if (!(av > 0)) return null;
  const ser = c.slice(s0, q), bigA = Number(p.pn_big_atr) ?? 0.8, big = ser.filter(k => bodyK(k) >= bigA * av);
  if (big.length < Math.max(1, Number(p.pn_big_n) || 3)) return null;
  const mb = big.reduce((s, k) => s + bodyK(k), 0) / big.length;
  const mn = Number(p.pn_min_atr) || 0; if (mn > 0 && ser.some(k => bodyK(k) < mn * av)) return null;
  const k = c[q], rg = k.high - k.low; if (!(rg > 0)) return null;
  if (bodyK(k) > (Number(p.pn_stop) || 0.5) * mb) return null;
  const tail = D > 0 ? k.high - Math.max(k.open, k.close) : Math.min(k.open, k.close) - k.low;
  if (p.pn_tail_on !== false && tail / rg * 100 < (Number(p.pn_tail) || 0)) return null; // 28.11.2026 (user): tail switchable – off = any small stop candle
  return { D, n, big: big.length, stopPct: Math.round(bodyK(k) / mb * 100), tail: Math.round(tail / rg * 100) };
}

const S = {
  n_sharp(x, p) {
    if (p.bot) return botSig(BP.sharpSeries(x.c, x.last, p)); // Telegram-bot logic
    // 17.11.2026 (user): two independent blocks that can run together. When both fire in opposite directions there
    // is no signal (unclear situation); the same direction gives one signal.
    const tr = p.sharp_on_trend ? sharpTrend(x, p) : null, rv = p.sharp_on_rev !== false ? sharpRev(x, p) : null;
    if (tr && rv) return tr.dir === rv.dir ? tr : null;
    return tr || rv;
  },
  n_levelrev(x, p) {
    // Diagnosis: a test sets globalThis.__lrWhy = [] to collect why there was no signal.
    const no = why => { if (globalThis.__lrWhy) globalThis.__lrWhy.push(why); return null; };
    const c = x.c, i = x.last, k = c[i], N = Number(p.lr_sd_period) || 20, len = Number(p.lr_lvl_len) || 50;
    if (i < len + 5) return no('history');
    const rng = j => c[j].high - c[j].low, bod = j => Math.abs(c[j].close - c[j].open);
    let sd = 0, ab = 0; for (let j = i - N + 1; j <= i; j++) { sd += rng(j); ab += bod(j); } sd /= N; ab /= N;
    if (!(sd > 0)) return no('sd');
    // --- Step 1: structure. Levels only from the history before the last lr_lvl_skip candles (a level must already exist).
    const from = i - len, to = i - Number(p.lr_lvl_skip ?? 2) - 1, zoneW = (Number(p.lr_zone_sd) || 1) * sd;
    const zones = (side) => {
      const pts = [];
      for (let j = from + 2; j <= to - 2; j++) {
        const v = side > 0 ? c[j].high : c[j].low;
        let ok = true; for (let q = j - 2; q <= j + 2; q++) if (q !== j && (side > 0 ? c[q].high > v : c[q].low < v)) ok = false;
        if (ok) pts.push(v);
      }
      pts.sort((a, b) => a - b);
      const out = [];
      for (const v of pts) { const z = out[out.length - 1]; if (z && v - z.lo <= zoneW) { z.hi = v; z.n++; } else out.push({ lo: v, hi: v, n: 1 }); }
      // The extreme of the whole stretch also counts as a level.
      let ext = side > 0 ? -Infinity : Infinity; for (let j = from; j <= to; j++) ext = side > 0 ? Math.max(ext, c[j].high) : Math.min(ext, c[j].low);
      const minT = Number(p.lr_min_touches) || 2;
      // A level is a zone, not one price: widen it by lr_zone_pad × SD on both sides (a close one pip past it is still "at" it).
      const pad = Number(p.lr_zone_pad ?? 0.25) * sd;
      return out.filter(z => z.n >= minT).concat([{ lo: ext, hi: ext, n: 1, ext: true }]).map(z => ({ ...z, rlo: z.lo, rhi: z.hi, lo: z.lo - pad, hi: z.hi + pad })); // rlo/rhi: the level itself
    };
    const close = k.close;
    const res = zones(1).filter(z => z.hi >= close - zoneW).sort((a, b) => a.lo - b.lo)[0];      // nearest above (or at) the price
    const sup = zones(-1).filter(z => z.lo <= close + zoneW).sort((a, b) => b.hi - a.hi)[0];     // nearest below (or at)
    const near = Number(p.lr_near_sd ?? 1.5) * sd;
    let atRes = !!res && (k.high >= res.lo || res.lo - close <= near);
    let atSup = !!sup && (k.low <= sup.hi || close - sup.hi <= near);
    // Every filter can be switched off (lr_use_* / lr_a_* / lr_b_*: false); only the levels and the side stay.
    const on = key => p[key] !== false;
    if (on('lr_use_corridor') && res && sup && res.rlo - sup.rhi < (Number(p.lr_corridor_sd) || 3) * sd) return no('corridor');
    // Both "near" (happens with loose settings): the level the candle really touched wins, otherwise the closer one.
    if (atRes && atSup) {
      const tRes = k.high >= res.lo, tSup = k.low <= sup.hi;
      if (tRes !== tSup) { atRes = tRes; atSup = tSup; }
      else if (res.lo - close < close - sup.hi) atSup = false; else atRes = false;
    }
    // --- Step 2: allowed direction from the place.
    if (!atRes && !atSup) return no('middle');                                                           // middle
    const dir = atSup ? 1 : -1, lvl = dir > 0 ? sup : res;
    if ((dir > 0 && p.lr_buy === false) || (dir < 0 && p.lr_sell === false)) return no('side_off');
    // Bans: closed beyond the level without coming back; flat market.
    if (on('lr_use_beyond') && (dir > 0 ? close < lvl.lo : close > lvl.hi)) return no('beyond_level');
    if (on('lr_use_flat')) {
      const fb = Number(p.lr_flat_bars) || 10;
      let fh = -Infinity, fl = Infinity; for (let j = i - fb + 1; j <= i; j++) { fh = Math.max(fh, c[j].high); fl = Math.min(fl, c[j].low); }
      if (fh - fl < (Number(p.lr_flat_sd) || 2) * sd) return no('flat');
    }
    // --- Step 3: room to the opposite level.
    const opp = dir > 0 ? res : sup;
    if (on('lr_use_space') && opp && (dir > 0 ? opp.rlo - close : close - opp.rhi) < (Number(p.lr_space_sd) || 2) * sd) return no('no_space');
    // --- Step 4: models (mirror for PUT: "tail" = wick on the level's side, "nose" = the other one).
    const r = rng(i), b = bod(i);
    // Early V-reversal (lr_b_early): c[i] is the forming candle – only model B, and its body must already reach
    // lr_b_early_pct % of the candle against the impulse. Entry now; the same signal is not sent again at the close.
    const live = k.time + 60 * (x.tfMin || 1) > Date.now() / 1000;
    if (live && !p.lr_b_early) return no('live_off');
    if (live && !(I.dirOf(k) === dir && b >= Number(p.lr_b_early_pct ?? 60) / 100 * r)) return no('early_body');
    const tail = dir > 0 ? Math.min(k.open, k.close) - k.low : k.high - Math.max(k.open, k.close);
    const nose = dir > 0 ? k.high - Math.max(k.open, k.close) : Math.min(k.open, k.close) - k.low;
    let A = false;
    if (!live && p.lr_model_a !== false && r > 0) {
      const pb = Number(p.lr_prior_bars) || 2;
      let against = 0; for (let j = i - 3; j < i; j++) if (I.dirOf(c[j]) === -dir) against++;
      const moved = dir > 0 ? c[i - 1].close < c[i - 3].open : c[i - 1].close > c[i - 3].open;
      const bodyEdge = dir > 0 ? Math.min(k.open, k.close) >= k.low + r * 2 / 3 : Math.max(k.open, k.close) <= k.high - r * 2 / 3;
      const touches = dir > 0 ? k.low <= lvl.hi : k.high >= lvl.lo;
      A = (!on('lr_a_prior') || (against >= pb && moved))
        && (!on('lr_a_touch') || touches)
        && (!on('lr_a_tail') || tail >= (Number(p.lr_tail_pct) || 60) / 100 * r)
        && (!on('lr_a_body') || (b <= (Number(p.lr_body_pct) || 30) / 100 * r && bodyEdge))
        && (!on('lr_a_nose') || nose <= Number(p.lr_nose_pct ?? 15) / 100 * r)
        && (!on('lr_a_size') || r >= (Number(p.lr_pin_min_sd) || 1) * sd)
        && tail > nose; // without any filter: at least the long wick on the level's side
    }
    let B = false;
    if (p.lr_model_b !== false && I.dirOf(k) === dir && (live || !on('lr_b_body') || b >= (Number(p.lr_vbody_pct) || 60) / 100 * r)) {
      // Vertical impulse against the trade ending right before the signal candle, in the level zone.
      const iMin = Number(p.lr_imp_min) || 3, iMax = Number(p.lr_imp_max) || 6;
      let n = 0, opposite = 0, small = 0, ok = true, sum = 0, prevClose = null;
      for (let j = i - 1; j >= i - iMax && j > 0; j--) {
        const d = I.dirOf(c[j]);
        const steps = on('lr_b_steps'); // each close further on, no pause of 2+ small candles
        if (d === -dir) { n++; sum += bod(j); if (bod(j) < 0.3 * sd) small++; else small = 0; if (steps && small >= 2) { ok = false; break; } }
        else if (opposite === 0 && bod(j) < 0.3 * sd && n > 0) { opposite++; continue; }
        else break;
        if (steps && prevClose !== null && (dir > 0 ? c[j].close <= prevClose : c[j].close >= prevClose)) { ok = false; break; }
        prevClose = c[j].close;
      }
      const startJ = i - n - opposite, last = c[i - 1];
      const move = dir > 0 ? c[startJ].open - last.close : last.close - c[startJ].open;
      const inZone = dir > 0 ? last.low <= lvl.hi + zoneW : last.high >= lvl.lo - zoneW;
      const lastBody = bod(i - 1), mid = (last.open + last.close) / 2;
      B = ok && n >= 1 && I.dirOf(last) === -dir
        && (!on('lr_b_count') || (n >= iMin && n <= iMax))
        && (!on('lr_b_move') || move >= (Number(p.lr_imp_move_sd) || 3) * sd)
        && (!on('lr_b_avgbody') || sum / n > ab)
        && (!on('lr_b_zone') || inZone)
        && (!on('lr_b_cover') || b >= lastBody || (dir > 0 ? close > mid : close < mid));
    }
    if (!A && !B) return no('no_model');
    // --- Step 5: strength 4 or 5.
    const pierced = dir > 0 ? k.low < lvl.lo : k.high > lvl.hi;
    const strong = (lvl.n >= 2 || lvl.ext) && (pierced || (A && B) || lvl.n >= 3);
    const power = strong ? 5 : 4;
    if (power < (Number(p.lr_min_strength) || 4)) return no('strength');
    const model = A && B ? 'A+B' : A ? 'A' : 'B';
    const lvlTxt = lvl.ext ? 'экстремум' : `${lvl.n} касания`, lvlDe = lvl.ext ? 'Extrem' : `${lvl.n} Berührungen`, lvlEn = lvl.ext ? 'extreme' : `${lvl.n} touches`;
    const s = sig(dir, power * 20, L(
      `${power}/5 · ${dir > 0 ? 'у поддержки' : 'у сопротивления'} (${lvlTxt})${pierced ? ', прокол с возвратом' : ''} · модель ${model}${A ? `, тень ${Math.round(100 * tail / r)}%` : ''}`,
      `${power}/5 · ${dir > 0 ? 'an Unterstützung' : 'an Widerstand'} (${lvlDe})${pierced ? ', durchstochen und zurück' : ''} · Modell ${model}${A ? `, Docht ${Math.round(100 * tail / r)}%` : ''}`,
      `${power}/5 · ${dir > 0 ? 'at support' : 'at resistance'} (${lvlEn})${pierced ? ', pierced and back' : ''} · model ${model}${A ? `, wick ${Math.round(100 * tail / r)}%` : ''}`), Number(p.expiry) || 60);
    s.model = model; // win rate per model in the statistics
    s.bar = k.time; // one signal per signal candle: an early one is not repeated after the close
    if (live) { s.entry = Math.floor(Date.now() / 1000); s.reason = addText(s.reason, L(' · рано (свеча ещё идёт)', ' · früh (Kerze läuft noch)', ' · early (candle still running)')); }
    return s;
  },
  // Confirmed reversal after a deep fall (user's prompt of 29.10.2026). M15/M5 give the levels, the fall, the reaction
  // and RSI 14; M1 gives the entry (break of the signal candle's high). CALL; with dr_sell also the mirror (PUT after
  // a rise into resistance). Every rule can be switched off except the level. The card lists every check.
  // Strong trend, entry at its start (user, 30.10.2026): ADX has just crossed a strong threshold and is rising, but is
  // not yet so high that the trend is ending; DI+/DI− clearly apart; big candles in the trend direction one after the
  // other; not late (few trend candles so far, price not stretched far from the EMA). One signal per trend start.
  n_strongtrend(x, p) {
    const c = x.c, i = x.last, a = x.adx, atr = x.atr[i], k = c[i];
    if (!a[i] || !a[i - 3] || !(atr > 0)) return null;
    const thr = Number(p.st_adx) || 25, fresh = Number(p.st_fresh) || 3;
    // ADX crossed the threshold within the last st_fresh candles and keeps rising.
    let crossAt = -1; for (let j = i; j > i - fresh && j > 0; j--) if (a[j] && a[j - 1] && a[j].adx >= thr && a[j - 1].adx < thr) { crossAt = j; break; }
    if (crossAt < 0) return null;
    if (!(a[i].adx > a[i - 2].adx)) return null;
    if (p.st_adx_max && a[i].adx > p.st_adx_max) return null; // already very high: the trend may be ending
    const dir = Math.sign(a[i].pdi - a[i].mdi);
    if (!dir || Math.abs(a[i].pdi - a[i].mdi) < (Number(p.st_di_gap) || 0)) return null;
    // Extra confirmations of the impulse, each switchable with its own settings: Vortex (VI+ above VI− for up),
    // MACD (line above signal for up), RSI (above the middle line for up; optional upper limit, 0 = none).
    if (p.st_use_vortex) {
      const v = I.vortex(c, Number(p.st_vortex_period) || 14)[i];
      if (!v || Math.sign(v.plus - v.minus) !== dir) return null;
    }
    if (p.st_use_macd) {
      const mc = I.macd(x.close, Number(p.st_macd_fast) || 12, Number(p.st_macd_slow) || 26, Number(p.st_macd_signal) || 9);
      if (mc.line[i] == null || mc.signal[i] == null || Math.sign(mc.line[i] - mc.signal[i]) !== dir) return null;
    }
    if (p.st_use_rsi) {
      const r = x.rsi(Number(p.st_rsi_period) || 14)[i], mid = Number(p.st_rsi_mid ?? 50), mx = Number(p.st_rsi_max) || 0;
      if (r == null || (dir > 0 ? r <= mid : r >= 100 - mid)) return null;
      if (mx && (dir > 0 ? r >= mx : r <= 100 - mx)) return null;
    }
    // Big candles: of the last st_big_n, at least st_big_k go the trend way with a body ≥ st_body_atr × ATR;
    // the signal candle itself too, with a solid body (≥ 50 % of its range).
    const n = Number(p.st_big_n) || 3, need = Number(p.st_big_k) || 2, bmin = (Number(p.st_body_atr) || 0) * atr;
    let big = 0; for (let j = i - n + 1; j <= i; j++) if (I.dirOf(c[j]) === dir && I.body(c[j]) >= bmin) big++;
    if (big < need) return null;
    if (I.dirOf(k) !== dir || I.body(k) < bmin || I.body(k) < 0.5 * (k.high - k.low)) return null;
    // Not late: how many trend candles in a row so far, and how far the price is from the EMA.
    let run = 0; for (let j = i; j >= 0 && I.dirOf(c[j]) === dir; j--) run++;
    if (p.st_max_run && run > p.st_max_run) return null;
    const e = x.ema(Number(p.st_ema) || 20)[i], ext = e == null ? 0 : (k.close - e) * dir / atr;
    if (ext < 0) return null; // price on the wrong side of the EMA
    if (p.st_max_ext && ext > p.st_max_ext) return null;
    // Higher timeframes (switchable): the trend on M5 / M15 goes the same way as the impulse (close on the trend side
    // of EMA 20 and the EMA pointing that way).
    const htf = cands => {
      if (!cands || cands.length < 25) return 0;
      const cl = cands.map(q => q.close), e = I.ema(cl, 20), L = cl.length - 1;
      return cl[L] > e[L] && e[L] > e[L - 2] ? 1 : cl[L] < e[L] && e[L] < e[L - 2] ? -1 : 0;
    };
    const tf = [p.st_use_m5 && 'M5', p.st_use_m15 && 'M15'].filter(Boolean);
    for (const t of tf) if (htf(x.ctx?.[t]) !== dir) return null;
    // Against the impulse (st_fade): after such a run the price on OTC minutes more often snaps back – trade that.
    const fade = !!p.st_fade, out = fade ? -dir : dir;
    if ((out > 0 && p.st_buy === false) || (out < 0 && p.st_sell === false)) return null;
    const tfTxt = tf.length ? ` · ${tf.join('+')} в ту же сторону` : '', tfDe = tf.length ? ` · ${tf.join('+')} gleich` : '', tfEn = tf.length ? ` · ${tf.join('+')} same way` : '';
    const s = sig(out, Math.min(99, 60 + a[i].adx), L(
      `${fade ? 'против импульса: ' : ''}сильный тренд ${dir > 0 ? 'вверх' : 'вниз'}: ADX ${a[i].adx.toFixed(0)} (пробил ${thr}), ${big} из ${n} больших свечей, ${run} св. подряд, от EMA ${ext.toFixed(1)} ATR${tfTxt}`,
      `${fade ? 'gegen den Impuls: ' : ''}starker Trend ${dir > 0 ? 'aufwärts' : 'abwärts'}: ADX ${a[i].adx.toFixed(0)} (über ${thr}), ${big} von ${n} großen Kerzen, ${run} in Folge, ${ext.toFixed(1)} ATR von der EMA${tfDe}`,
      `${fade ? 'against the impulse: ' : ''}strong trend ${dir > 0 ? 'up' : 'down'}: ADX ${a[i].adx.toFixed(0)} (crossed ${thr}), ${big} of ${n} big candles, ${run} in a row, ${ext.toFixed(1)} ATR from the EMA${tfEn}`), Number(p.expiry) || 120);
    s.bar = c[crossAt].time; // one signal per trend start
    return s;
  },
  n_deeprev(x, p) {
    const no = why => { if (globalThis.__drWhy) globalThis.__drWhy.push(why); return null; };
    const m1 = x.c, m5 = x.ctx?.M5, m15 = x.ctx?.M15;
    if (!m5 || m5.length < 40 || !m15 || m15.length < 30) return no('нет истории M5/M15');
    const on = k => p[k] !== false;
    for (const dir of [1, -1]) {
      if (dir > 0 && p.dr_buy === false) continue;
      if (dir < 0 && !p.dr_sell) continue;
      const r = deepRev(m1, m5, m15, p, dir, on);
      if (r && r.dir) return r;
      if (r && r.why) no(r.why);
    }
    return null;
  },
  n_ma25(x, p) { return botSig(BP.ma25(x.c, x.last, p, x.tfMin || 1)); }, // as in the Telegram bot
  // Impulse of N candles >= X ATR, then the first candle against it -> rebound.
  // Exhaustion: strong drop, then a candle with long lower wick closing up.
  // Reversal (user's prompt): zones of ≥ ls_touches M15 swing points; on M1 it runs once per closed M5 candle. The M5 candle is a pin bar touching
  // the zone and closing back, price came slowly (no big candle), the zone is not sawn through. Stochastic 3 1 1 has one line (%K = %D), so
  // "lines crossed" cannot happen: it must be in the zone and turning.
  n_levelstoch(x, p) {
    if (p.ls_no_otc !== false && x.otc) return null;
    const lastT = x.c[x.last].time;
    // 11.11.2026 (user's 1.0.199 list): pin-bar timeframe ls_tf M1–M5 (strategy runs on M1, once per closed candle of that TF);
    // the M15 level is optional (ls_level, off by default).
    const pm = parseInt(String(p.ls_tf || 'M5').slice(1), 10) || 5;
    let m5;
    if (x.tfMin === 1) { if (pm > 1 && (lastT + 60) % (pm * 60)) return null; m5 = pm === 1 ? x.c : I.resample(x.c, pm); } else if (x.tfMin === pm) m5 = x.c; else return null;
    // Level (user 17.11.2026): by default on the pin bar's own timeframe ("pin bar on M1 → M1 level"), or M15 as before.
    const useLevel = p.ls_level === true, lvM15 = p.ls_level_tf === 'M15', m15 = lvM15 ? x.ctx?.M15 : null;
    if (m5.length < 20 || (useLevel && lvM15 && (!m15 || m15.length < 30))) return null;
    const h = new Date(lastT * 1000).getUTCHours(); if (h < Number(p.ls_hour_from) || h >= Number(p.ls_hour_to)) return null;
    const i = m5.length - 1, k = m5[i], atr = I.atr(m5, Number(p.ls_atr_period) || 14)[i]; if (!(atr > 0)) return null;
    const rr = k.high - k.low, body = Math.abs(k.close - k.open), lower = Math.min(k.open, k.close) - k.low, upper = k.high - Math.max(k.open, k.close);
    const d = lower >= 2 * body && lower >= 0.5 * rr && lower > upper ? 1 : upper >= 2 * body && upper >= 0.5 * rr && upper > lower ? -1 : 0;
    if (!d || !(rr > 0)) return null;
    const zw = (Number(p.ls_zone_atr) || 0.5) * atr, tip = d > 0 ? k.low : k.high;
    const lv = lvM15 ? m15 : m5.slice(0, i), lvName = lvM15 ? 'M15' : 'M' + pm; // the pin bar itself is not part of its level
    const zone = useLevel ? swingZones(lv,d > 0 ? -1 : 1, zw, 0).filter(z => z.n >= (Number(p.ls_touches) || 2) && tip >= z.lo - zw && tip <= z.hi + zw && (d > 0 ? k.close >= z.lo : k.close <= z.hi))[0] : { n: 0, lo: tip, hi: tip };
    if (!zone) return null;
    for (let j = i - 3; j < i; j++) if (Math.abs(m5[j].close - m5[j].open) >= (Number(p.ls_big_atr) || 1.5) * atr) return null;
    if ((m5[i - 1].close - m5[i - 4].close) * d >= 0) return null; // must come from the other side
    if (useLevel) { const mid = (zone.lo + zone.hi) / 2; let saw = 0;
      for (let j = Math.max(1, lv.length - 30); j < lv.length; j++) if ((lv[j].close - mid) * (lv[j - 1].close - mid) < 0) saw++;
      if (saw > (Number(p.ls_saw) || 3)) return null; }
    const st = I.stoch(m5, Number(p.ls_stoch_k) || 3, Number(p.ls_stoch_slow) || 1, Number(p.ls_stoch_d) || 1).k, z = Number(p.ls_stoch_zone) || 20;
    if (st[i] == null || st[i - 1] == null || (st[i] - st[i - 1]) * d <= 0) return null;
    if (d > 0 ? Math.min(st[i], st[i - 1]) >= z : Math.max(st[i], st[i - 1]) <= 100 - z) return null;
    // Flat market = no signals (user 14.11.2026): ADX on M5 below ls_flat_adx → the market stands still, skip.
    if (p.ls_flat_on === true) {
      // ls_flat_tf: timeframe of the ADX (user 14.11.2026: "I trade on M2, not M5"), M1–M5, default M5.
      const ft = parseInt(String(p.ls_flat_tf || 'M5').slice(1), 10) || 5, src = x.ctx?.M1 && x.ctx.M1.length >= x.c.length ? x.ctx.M1 : x.c;
      const f5 = ft === 5 && x.ctx?.M5 && x.ctx.M5.length >= 40 ? x.ctx.M5 : ft === 1 ? src : I.resample(src, ft), fa = I.adx(f5, Number(p.ls_flat_period) || 14)[f5.length - 1];
      if (!fa || fa.adx < (Number(p.ls_flat_adx) || 23)) return null;
    }
    // M5 confirms (user 17.11.2026, his manual way): the M5 candle that contains the pin bar's close already goes the
    // signal's way and is still small (body at most ls_m5_body average M5 candles) = the start of the move.
    if (p.ls_m5_on === true) {
      const src = x.ctx?.M1 && x.ctx.M1.length >= x.c.length ? x.ctx.M1 : x.tfMin === 1 ? x.c : null; if (!src) return null;
      const r5 = I.resample(src, 5), q = r5[r5.length - 1], a5 = I.atr(r5, 14)[r5.length - 1];
      if (!q || !(a5 > 0) || (q.close - q.open) * d <= 0 || Math.abs(q.close - q.open) > (Number(p.ls_m5_body) || 1) * a5) return null;
    }
    if (!useLevel) return Object.assign(sig(d, 75, L(`пин-бар M${pm}, Stochastic разворачивается ${d > 0 ? 'вверх' : 'вниз'}`, `M${pm}-Pinbar, Stochastic dreht ${d > 0 ? 'nach oben' : 'nach unten'}`, `M${pm} pin bar, Stochastic turning ${d > 0 ? 'up' : 'down'}`)), { noFlip: true });
    return Object.assign(sig(d, 75, d > 0
      ? L(`пин-бар M${pm} от поддержки ${lvName} (${zone.n} касания), Stochastic разворачивается вверх`, `M${pm}-Pinbar an ${lvName}-Unterstützung (${zone.n} Berührungen), Stochastic dreht nach oben`, `M${pm} pin bar at ${lvName} support (${zone.n} touches), Stochastic turning up`)
      : L(`пин-бар M${pm} от сопротивления ${lvName} (${zone.n} касания), Stochastic разворачивается вниз`, `M${pm}-Pinbar an ${lvName}-Widerstand (${zone.n} Berührungen), Stochastic dreht nach unten`, `M${pm} pin bar at ${lvName} resistance (${zone.n} touches), Stochastic turning down`)), { noFlip: true });
  },
  // Copy of pin bar + Stochastic with "market weather" filters (user 14.11.2026; history test on 18 OTC pairs: all signals 53 %,
  // against EMA50 + ADX M5 ≥ 23 + ATR ≤ average 67 % at 4 min, n 94, same in both halves). Each filter can be switched off.
  n_lsweather(x, p) {
    const r = S.n_levelstoch(x, p); if (!r) return null;
    const c = x.c, i = x.last, d = r.dir;
    if (p.lw_trend_on !== false) {
      const per = Number(p.lw_ema) || 50, e = I.ema(c.map(k => k.close), per), a = I.atr(c, 14)[i];
      if (e[i] == null || e[i - 10] == null || !(a > 0)) return null;
      const slope = (e[i] - e[i - 10]) / a; // EMA move over 10 candles in ATR
      if (Math.sign(slope) === d || Math.abs(slope) < (Number(p.lw_slope_min) || 0)) return null; // only against the move
      if (Math.abs(slope) * 100 < (Number(p.lw_slope_pct) || 0)) return null; // slope % of an ATR (user 15.11.2026), 0 = off
    }
    if (p.lw_adx_on !== false) {
      const at = parseInt(String(p.lw_adx_tf || 'M5').slice(1), 10) || 5, src = x.ctx?.M1 && x.ctx.M1.length >= c.length ? x.ctx.M1 : c; // ADX timeframe (14.11.2026)
      const m5 = at === 5 && x.ctx?.M5 && x.ctx.M5.length >= 40 ? x.ctx.M5 : at === 1 ? src : I.resample(src, at), a5 = I.adx(m5, Number(p.lw_adx_period) || 14)[m5.length - 1];
      if (!a5 || a5.adx < (Number(p.lw_adx_min) || 23)) return null;
    }
    if (p.lw_atr_on !== false) {
      const at = I.atr(c, Number(p.lw_atr_period) || 14); let s = 0, n = 0;
      for (let j = Math.max(0, i - 100); j < i; j++) if (at[j] > 0) { s += at[j]; n++; }
      if (!n || !(at[i] > 0) || at[i] / (s / n) > (Number(p.lw_atr_max) || 1)) return null;
    }
    return r;
  },
  n_adxonly(x, p) {
    const i = x.last, n = Number(p.ax_period) || 14, lv = Number(p.ax_level) || 25;
    const a = n === 14 ? x.adx : I.adx(x.c, n), b = a[i], b0 = a[i - 1];
    if (!b || !b0 || b.pdi === b.mdi) return null;
    const mode = p.ax_dir || 'BOTH', up = b0.adx < lv && b.adx >= lv, down = b0.adx >= lv && b.adx < lv;
    if (!(up && mode !== 'DOWN') && !(down && mode !== 'UP')) return null;
    const top = b.pdi > b.mdi ? 1 : -1, d = up ? top : -top, dt = top > 0 ? '+' : '−';
    const why = up ? L(`вверх, вход по DI${dt}`, `nach oben, Einstieg mit DI${dt}`, `upwards, entry with DI${dt}`) : L(`вниз, вход против DI${dt}`, `nach unten, Einstieg gegen DI${dt}`, `downwards, entry against DI${dt}`);
    return Object.assign(sig(d, 75, L(`ADX ${b0.adx.toFixed(1)} → ${b.adx.toFixed(1)} пересёк ${lv} ${why.ru}`, `ADX ${b0.adx.toFixed(1)} → ${b.adx.toFixed(1)} kreuzt ${lv} ${why.de}`, `ADX ${b0.adx.toFixed(1)} → ${b.adx.toFixed(1)} crossed ${lv} ${why.en}`)), { noFlip: true });
  },
  // Trend M5 + entry on a small timeframe (user 09.11.2026: S15 candles, expiry 1 min, trend from M5).
  // Trend: M5 EMA (tr_m5_ema) rising/falling over 3 candles, last M5 close on that side, ADX ≥ tr_adx with the DI in line.
  // Entry on the strategy's own timeframe: within the last tr_pull candles price pulled back to the fast EMA (low ≤ EMA for up),
  // the pullback had at least one candle against the trend, now the first candle with the trend closes above the fast EMA and
  // the previous candle's high, not more than tr_ext ATR away from the EMA. Down = mirror.
  n_trend15(x, p) {
    const c = x.c, i = x.last, atr = x.atr[i]; if (!(atr > 0) || i < 30) return null;
    // 14.11.2026 (user: settings must not contradict each other): one mode select tr_mode instead of three switches that could
    // be on together. Old settings without tr_mode keep their mode. One ADX threshold (tr_adx, period tr_adx_period) for all modes.
    { const md = p.tr_mode || (p.tr_cross ? 'CROSS' : p.tr_turn ? 'TURN' : p.tr_nopull ? 'TREND' : 'BOUNCE');
      p = { ...p, tr_cross: md === 'CROSS', tr_turn: md === 'TURN', tr_nopull: md === 'TREND', tr_mode_adx: p.tr_mode ? Number(p.tr_adx) || 0 : p.tr_mode_adx }; }
    // 11.11.2026 (user's 1.0.199 list): one trend MA – period tr_m5_ema, type tr_ma (EMA/SMA), timeframe tr_tf (M1–M5) – used
    // by the turn, trend-only and cross modes and the trend of the basic mode. Variable names keep "m5" for the trend candles.
    const tm = parseInt(String(p.tr_tf || 'M5').slice(1), 10) || 5, TF = 'M' + tm;
    let m5 = tm === 5 ? x.ctx && x.ctx.M5 : null;
    if ((!m5 || m5.length < 60) && x.ctx && x.ctx.M1) m5 = tm === 1 ? x.ctx.M1 : I.resample(x.ctx.M1, tm);
    if (!m5 || m5.length < 30) return null;
    const MA = (arr, per) => (p.tr_ma === 'SMA' ? I.sma(arr, per) : I.ema(arr, per));
    const n = m5.length - 1, ep = Number(p.tr_m5_ema) || 50, e5 = MA(m5.map(k => k.close), ep), adP = Number(p.tr_adx_period) || 14, ad = I.adx(m5, adP)[n];
    const MAN = (p.tr_ma === 'SMA' ? 'SMA' : 'EMA');
    // Mode filters (11.11.2026): ADX on the trend TF at least tr_mode_adx for turn/cross; "saw" – at most tr_saw closes across the
    // fast MA on the entry TF in the last 20 candles (price sawing around the line = no trend); freshness – the close at most
    // tr_fresh ATR (trend TF) away from the trend MA, so the move has not already run. 0 = off.
    const modeAdx = Number(p.tr_mode_adx) || 0, adxOk = () => !modeAdx || (ad && ad.adx >= modeAdx);
    const efS = MA(c.map(k => k.close), Number(p.tr_ema) || 20);
    const sawOk = () => { const mx = Number(p.tr_saw) || 0; if (!mx) return true; let k = 0;
      for (let j = i - 19; j <= i; j++) if (j > 0 && efS[j] != null && efS[j - 1] != null && Math.sign(c[j].close - efS[j]) !== Math.sign(c[j - 1].close - efS[j - 1])) k++;
      return k <= mx; };
    const atr5 = I.atr(m5, 14)[n];
    // EMA slope % (user 15.11.2026): the trend MA moved at least tr_slope_pct % of an ATR over the last 5 candles of the trend
    // TF in the signal direction (100 % = one ATR). 0 = off.
    const slopeOk = dd => { const sp = Number(p.tr_slope_pct) || 0; return !sp || (atr5 > 0 && e5[n] != null && e5[n - 5] != null && (e5[n] - e5[n - 5]) * dd / atr5 * 100 >= sp); };
    const freshOk = () => { const f = Number(p.tr_fresh) || 0; return !f || !(atr5 > 0) || e5[n] == null || Math.abs(m5[n].close - e5[n]) <= f * atr5; };
    // EMA turn (user 09.11.2026: "signal when EMA 50 turns up", early, no other rules): on the closed M5 candle the EMA moves
    // up (down) after it moved down (flat/up) on the candle before. One signal per pair per M5 candle.
    // Confirmation on the strategy's own timeframe (user 09.11.2026: CALL came when S15 had already turned down): close on the
    // trend side of the fast EMA, that EMA moving the same way over 2 candles, and not the last 2 candles both against the trend.
    const ef0 = efS;
    const conf = dd => { if (p.tr_confirm === false) return true; const e = ef0; if (e[i] == null || e[i - 2] == null) return false;
      if ((c[i].close - e[i]) * dd <= 0 || (e[i] - e[i - 2]) * dd <= 0) return false;
      return !(I.dirOf(c[i]) === -dd && I.dirOf(c[i - 1]) === -dd); };
    // EMA cross (user 09.11.2026: "the move starts where EMA 20 crosses EMA 50"): on the closed candle the fast EMA crossed the
    // slow one, on the strategy's timeframe (S15) or on M5 (tr_cross_tf). Only on a lively market: the last 10 candles average at
    // least tr_cross_vol × the range of the last 100 (0 = off). One signal per candle. No S15 confirmation needed (the cross is it).
    if (p.tr_cross) {
      const onM5 = p.tr_cross_tf === 'M5', src = onM5 ? m5 : c, j = onM5 ? n : i;
      const cl = src.map(q => q.close), f = MA(cl, Number(p.tr_ema) || 20), s = MA(cl, ep);
      if (f[j] != null && s[j] != null && f[j - 1] != null && s[j - 1] != null) {
        const dx = Math.sign(f[j] - s[j]), d0 = Math.sign(f[j - 1] - s[j - 1]);
        const vmin = Number(p.tr_cross_vol) || 0;
        let lively = true;
        if (vmin && j >= 100) { const rg = (a, b) => { let t = 0; for (let q = a; q <= b; q++) t += src[q].high - src[q].low; return t / (b - a + 1); }; lively = rg(j - 9, j) >= vmin * rg(j - 99, j); }
        // No flat (user 09.11.2026: "when both lines run through the candles, no signal"): before the cross the price must have
        // been away from the slow EMA – of the candles 4–12 back at most 2 touch it – and no other cross in the last 30 candles.
        let calm = true;
        if (p.tr_cross_flat !== false) {
          let touch = 0; for (let q = j - 12; q <= j - 4; q++) if (q >= 0 && s[q] != null && src[q].low <= s[q] && src[q].high >= s[q]) touch++;
          let other = false; for (let q = j - 30; q < j - 1; q++) if (q > 0 && f[q] != null && s[q] != null && f[q - 1] != null && s[q - 1] != null && Math.sign(f[q] - s[q]) !== Math.sign(f[q - 1] - s[q - 1])) other = true;
          calm = touch <= 2 && !other;
        }
        if (dx && d0 && dx !== d0 && lively && calm && adxOk() && sawOk() && slopeOk(dx) && (dx > 0 ? p.tr_buy !== false : p.tr_sell !== false)) {
          const tfn = onM5 ? TF : 'S15'; // 'M5' choice = the trend timeframe (tr_tf)
          return Object.assign(sig(dx, 75, L(`${MAN} ${Number(p.tr_ema) || 20} пересекла ${MAN} ${ep} ${dx > 0 ? 'снизу вверх' : 'сверху вниз'} на ${tfn}`, `${MAN} ${Number(p.tr_ema) || 20} kreuzt ${MAN} ${ep} ${dx > 0 ? 'nach oben' : 'nach unten'} auf ${tfn}`, `${MAN} ${Number(p.tr_ema) || 20} crossed ${MAN} ${ep} ${dx > 0 ? 'upwards' : 'downwards'} on ${tfn}`)), { noFlip: true, bar: src[j].time });
        }
      }
    }
    // With tr_turn and no turn on this M5 candle the other modes still run (before, tr_turn blocked tr_nopull).
    const s1t = e5[n] != null && e5[n - 2] != null ? Math.sign(e5[n] - e5[n - 1]) : 0, s0t = s1t ? Math.sign(e5[n - 1] - e5[n - 2]) : 0;
    if (p.tr_turn && s1t && s1t !== s0t && (s1t > 0 ? p.tr_buy !== false : p.tr_sell !== false) && conf(s1t) && adxOk() && sawOk() && freshOk() && slopeOk(s1t)) {
      const s1 = s1t;
      return Object.assign(sig(s1, 75, L(`${MAN} ${ep} на ${TF} повернула ${s1 > 0 ? 'вверх' : 'вниз'} — возможное начало тренда`, `${MAN} ${ep} auf ${TF} dreht ${s1 > 0 ? 'nach oben' : 'nach unten'} – möglicher Trendbeginn`, `${MAN} ${ep} on ${TF} turned ${s1 > 0 ? 'up' : 'down'} – possible trend start`)), { noFlip: true, bar: m5[n].time });
    }
    if (e5[n] == null || e5[n - 3] == null || !ad) return null;
    const d = e5[n] > e5[n - 3] ? 1 : e5[n] < e5[n - 3] ? -1 : 0; if (!d) return null;
    if ((m5[n].close - e5[n]) * d <= 0 || !slopeOk(d)) return null;
    if (ad.adx < (Number(p.tr_adx) || 0) || (ad.pdi - ad.mdi) * d <= 0) return null;
    if (d > 0 ? p.tr_buy === false : p.tr_sell === false) return null;
    // Clean trend (user 09.11.2026: "pullback up, pullback up", not a chaotic trend):
    // tr_side = % of the last 12 M5 closes on the trend side of the EMA; tr_steps = the last N blocks of 4 M5 candles each make
    // a higher low (up) / lower high (down) – every pullback ends higher than the one before. 0 = off.
    const side = Number(p.tr_side) || 0;
    if (side) { let ok = 0; for (let j = n - 11; j <= n; j++) if (e5[j] != null && (m5[j].close - e5[j]) * d > 0) ok++; if (ok / 12 * 100 < side) return null; }
    const steps = Number(p.tr_steps) || 0;
    if (steps >= 2) {
      const ext = b => { const s = m5.slice(n - 4 * (b + 1) + 1, n - 4 * b + 1); return d > 0 ? Math.min(...s.map(q => q.low)) : Math.max(...s.map(q => q.high)); };
      if (n < 4 * steps) return null;
      for (let b = 0; b < steps - 1; b++) if ((ext(b) - ext(b + 1)) * d <= 0) return null;
    }
    // Trend only, no pullback rules (user 09.11.2026: "send me the trends, I look for the pullbacks myself"): signal as soon as
    // the M5 trend holds, at most one per pair per M5 candle (bar). Stronger trend (ADX, EMA slope) = higher strength.
    if (p.tr_nopull) {
      // Not every M5 candle: at the start of the trend run, then a reminder every 6 M5 candles (30 min) while it lasts.
      const ad5 = I.adx(m5, adP), base = j => e5[j] != null && e5[j - 3] != null && ad5[j] && Math.sign(e5[j] - e5[j - 3]) === d
        && (m5[j].close - e5[j]) * d > 0 && ad5[j].adx >= (Number(p.tr_adx) || 0) && (ad5[j].pdi - ad5[j].mdi) * d > 0;
      let run = 0; for (let j = n - 1; j >= 3 && base(j); j--) run++;
      if (run % 6 !== 0 || !conf(d) || !sawOk() || !freshOk()) return null;
      const slope = Math.abs(e5[n] - e5[n - 3]) / (I.atr(m5, 14)[n] || 1);
      const str = Math.min(99, Math.round(60 + ad.adx * 0.6 + slope * 10));
      return Object.assign(sig(d, str, L(`тренд ${TF} ${d > 0 ? 'вверх' : 'вниз'}, ADX ${ad.adx.toFixed(0)} — ищите откат для входа`, `${TF}-Trend ${d > 0 ? 'aufwärts' : 'abwärts'}, ADX ${ad.adx.toFixed(0)} – Rücklauf für den Einstieg suchen`, `${TF} trend ${d > 0 ? 'up' : 'down'}, ADX ${ad.adx.toFixed(0)} – look for a pullback to enter`)), { noFlip: true, bar: m5[n].time });
    }
    // The basic pullback entry runs only when no mode switch is on (user 09.11.2026: only "cross" was on, yet a pullback
    // signal came from this basic mode).
    if (p.tr_cross || p.tr_turn || p.tr_nopull) return null;
    if (!sawOk()) return null;
    const ef = efS, k = c[i], pv = c[i - 1];
    if (ef[i] == null || (k.close - k.open) * d <= 0) return null;
    if ((k.close - ef[i]) * d <= 0 || (k.close - (d > 0 ? pv.high : pv.low)) * d <= 0) return null;
    if ((k.close - ef[i]) * d > (Number(p.tr_ext) || 1.5) * atr) return null;
    const W = Math.max(2, Number(p.tr_pull) || 6);
    let touch = -1; for (let j = i - 1; j >= i - W; j--) if ((d > 0 ? c[j].low <= ef[j] : c[j].high >= ef[j])) { touch = j; break; }
    if (touch < 0) return null;
    let against = false; for (let j = touch; j < i; j++) { const dj = I.dirOf(c[j]); if (dj === -d) against = true; if (j > touch && dj === d) return null; } // first candle with the trend after the touch
    if (!against) return null;
    return Object.assign(sig(d, 75, L(`тренд M5 ${d > 0 ? 'вверх' : 'вниз'} (ADX ${ad.adx.toFixed(0)}), откат к EMA ${Number(p.tr_ema) || 20} закончился`, `M5-Trend ${d > 0 ? 'aufwärts' : 'abwärts'} (ADX ${ad.adx.toFixed(0)}), Rücklauf zur EMA ${Number(p.tr_ema) || 20} beendet`, `M5 trend ${d > 0 ? 'up' : 'down'} (ADX ${ad.adx.toFixed(0)}), pullback to EMA ${Number(p.tr_ema) || 20} over`)), { noFlip: true });
  },
  // 🧪 5 s before the close (11.11.2026): the forming candle already has a body of pc_atr × ATR with little pullback; entry = next candle.
  n_preclose(x, p) {
    const c = x.c, i = x.last, k = c[i], tf = (c[i].time - c[i - 1].time) || 60, now = Date.now() / 1000, left = k.time + tf - now;
    if (left <= 0 || left > (Number(p.pc_sec) || 5)) return null;
    const atr = x.atr[i - 1]; if (!(atr > 0)) return null;
    const mv = k.close - k.open, d = Math.sign(mv); if (!d || Math.abs(mv) < (Number(p.pc_atr) || 0.8) * atr) return null;
    const ext = d > 0 ? k.high : k.low, run = Math.abs(ext - k.open), back = Math.abs(ext - k.close);
    if (run > 0 && back / run * 100 > (Number(p.pc_back) || 30)) return null;
    return Object.assign(sig(d, 75, L(`⏰ за ${Math.round(left)} с до закрытия свеча прошла ${(Math.abs(mv) / atr).toFixed(1)} ATR ${d > 0 ? 'вверх' : 'вниз'} — вход на следующую`, `⏰ ${Math.round(left)} s vor Schluss ${(Math.abs(mv) / atr).toFixed(1)} ATR ${d > 0 ? 'nach oben' : 'nach unten'} – Einstieg in die nächste`, `⏰ ${Math.round(left)} s before the close the candle moved ${(Math.abs(mv) / atr).toFixed(1)} ATR ${d > 0 ? 'up' : 'down'} – entry into the next`)), { entry: k.time + tf, bar: k.time, noFlip: true });
  },
  // 🧪 Fractal breakout (11.11.2026): first close beyond the latest confirmed fractal; early = inside the forming candle.
  n_fractal(x, p) {
    const c = x.c, i = x.last, atr = x.atr[i] || x.atr[i - 1]; if (!(atr > 0) || i < 10) return null;
    const tf = (c[i].time - c[i - 1].time) || 60, forming = c[i].time + tf > Date.now() / 1000;
    if (forming && !p.fr_early) return null;
    const look = Math.max(6, Number(p.fr_lookback) || 30), fr = I.fractals(c.slice(Math.max(0, i - look), i)), base = Math.max(0, i - look);
    const hi = fr.filter(q => q.type === 'high').pop(), lo = fr.filter(q => q.type === 'low').pop();
    const k = c[i], far = (Number(p.fr_far) || 0) * atr;
    for (const [q, d] of [[hi, 1], [lo, -1]]) {
      if (!q) continue;
      const lvl = q.price, at = base + q.i;
      let before = false; for (let j = at + 1; j < i; j++) if ((c[j].close - lvl) * d > 0) before = true; // already broken earlier
      if (before || (k.close - lvl) * d <= 0) continue;
      if (far && (k.close - lvl) * d > far) continue;
      return Object.assign(sig(d, 75, L(`${forming ? '⏰ ' : ''}пробой фрактала ${d > 0 ? 'вверх' : 'вниз'}${forming ? ' (рано, внутри свечи)' : ''}`, `${forming ? '⏰ ' : ''}Fraktal-Ausbruch ${d > 0 ? 'nach oben' : 'nach unten'}${forming ? ' (früh, in der Kerze)' : ''}`, `${forming ? '⏰ ' : ''}fractal breakout ${d > 0 ? 'up' : 'down'}${forming ? ' (early, inside the candle)' : ''}`)), { noFlip: true, bar: k.time, ...(forming ? { entry: Math.floor(Date.now() / 1000) } : {}) });
    }
    return null;
  },
  // Market (11.11.2026): close crosses the chosen MA, the MA slope agrees, the close is still near the line (fresh).
  n_market(x, p) {
    const c = x.c, i = x.last, atr = x.atr[i]; if (!(atr > 0)) return null;
    const per = Number(p.rk_period) || 50, cl = c.map(k => k.close), m = p.rk_ma === 'SMA' ? I.sma(cl, per) : I.ema(cl, per);
    const sb = Math.max(1, Number(p.rk_slope) || 3);
    if (m[i] == null || m[i - 1] == null || m[i - sb] == null) return null;
    const d = Math.sign(c[i].close - m[i]); if (!d) return null; let kind = 'cross';
    // 27.11.2026 (user): pierce = pullback. The line is under the candles (above for down), the candle's wick pierces it and the
    // candle closes back on the trend side -> signal with the trend (rk_pierce, on by default).
    if (Math.sign(c[i - 1].close - m[i - 1]) === d) { if (p.rk_pierce === false) return null;
      const pierce = d > 0 ? c[i].low < m[i] : c[i].high > m[i], before = Math.sign(c[i - 2].close - m[i - 2]) === d;
      if (!pierce || !before) return null; kind = 'pierce'; }
    if ((m[i] - m[i - sb]) * d <= 0) return null;
    // 27.11.2026 (user): no signal in the reversal zone – Stochastic 14/3/3 on the entry TF: no CALL at or above rk_st_hi (80),
    // no PUT at or below 100 - rk_st_hi (20). 0 = off.
    const SH = p.rk_st_hi == null ? 80 : Number(p.rk_st_hi); if (SH > 0) { const sk = I.stoch(c, 14, 3, 3).k[i]; if (sk != null && (d > 0 ? sk >= SH : sk <= 100 - SH)) return null; }
    // EMA slope % (user 15.11.2026): the line moved at least rk_slope_pct % of an ATR over those candles. 0 = off.
    const sp = Number(p.rk_slope_pct) || 0; if (sp && (m[i] - m[i - sb]) * d / atr * 100 < sp) return null;
    const fresh = Number(p.rk_fresh) || 0; if (fresh && Math.abs(c[i].close - m[i]) > fresh * atr) return null;
    // 27.11.2026 (user): the trend must be confirmed on M5 and on M15 (each switchable): CALL only when both go up, PUT only when both go down.
    // Trend on a TF = EMA 9 above EMA 21 and the close above EMA 9 on its closed candles, the mirror for down.
    const conf = [], now = serverNow();
    for (const [on, tm] of [[p.rk_m5 !== false, 5], [p.rk_m15 !== false, 15]]) { if (!on) continue;
      const src = (x.ctx && x.ctx['M' + tm] && x.ctx['M' + tm].length >= 30 ? x.ctx['M' + tm] : I.resample((x.ctx && x.ctx.M1) || c, tm)).filter(z => z.time + tm * 60 <= now + 60);
      if (!src || src.length < 25) return null; const tc = src.map(z => z.close), f9 = I.ema(tc, 9), s21 = I.ema(tc, 21), q = tc.length - 1;
      const tdir = f9[q] > s21[q] && tc[q] > f9[q] ? 1 : f9[q] < s21[q] && tc[q] < f9[q] ? -1 : 0; if (tdir !== d) return null; conf.push('M' + tm); }
    const trTxt = conf.length ? `, ${conf.join(' и ')} ${d > 0 ? 'вверх' : 'вниз'}` : '';
    const nm = (p.rk_ma === 'SMA' ? 'SMA ' : 'EMA ') + per;
    return Object.assign(sig(d, 75, L(`${kind === 'pierce' ? `прокол ${nm} ${d > 0 ? 'вниз' : 'вверх'} и возврат, свеча закрылась ${d > 0 ? 'выше' : 'ниже'} линии (откат)` : `цена пересекла ${nm} ${d > 0 ? 'снизу вверх' : 'сверху вниз'}`}, линия идёт ${d > 0 ? 'вверх' : 'вниз'}${trTxt}`, `Preis kreuzt ${nm} ${d > 0 ? 'nach oben' : 'nach unten'}, Linie läuft ${d > 0 ? 'aufwärts' : 'abwärts'}`, `price crossed ${nm} ${d > 0 ? 'upwards' : 'downwards'}, line heading ${d > 0 ? 'up' : 'down'}`)), { noFlip: true });
  },
  // Start of the move: EMA slope (user 15.11.2026: separate strategy with slope, bounce and trend). START = the trend MA's
  // slope (% of an ATR over es_bars candles of es_tf in the signal direction) just rose to es_slope or more – the move starts;
  // one signal per trend-TF candle. BOUNCE / TREND = the "Trend M5 + S15" logic with this slope as its filter.
  n_emastart(x, p) {
    const mode = p.es_mode || 'START';
    const q = { ...p, tr_tf: p.es_tf || 'M5', tr_ma: p.es_ma || 'EMA', tr_m5_ema: Number(p.es_period) || 50, tr_ema: Number(p.es_fast) || 20,
      tr_adx: Number(p.es_adx) || 0, tr_adx_period: Number(p.es_adx_period) || 14, tr_slope_pct: Number(p.es_slope) || 0,
      tr_pull: Number(p.es_pull) || 6, tr_ext: Number(p.es_ext) || 1.5, tr_buy: p.es_buy !== false, tr_sell: p.es_sell !== false,
      tr_confirm: p.es_confirm !== false, tr_side: 0, tr_steps: 0, tr_saw: 0, tr_fresh: Number(p.es_fresh) || 0 };
    if (mode === 'BOUNCE' || mode === 'TREND') return S.n_trend15(x, { ...q, tr_mode: mode });
    const tm = parseInt(String(q.tr_tf).slice(1), 10) || 5;
    let m5 = tm === 5 ? x.ctx && x.ctx.M5 : null;
    if ((!m5 || m5.length < 60) && x.ctx && x.ctx.M1) m5 = tm === 1 ? x.ctx.M1 : I.resample(x.ctx.M1, tm);
    if (!m5 || m5.length < 40) return null;
    const bb = Number(p.es_bars), n = m5.length - 1, B = Math.max(1, bb || 5), lim = Number(p.es_slope) || 20; // 0 = 5 candles as before 1.0.208 (1.0.208 made 0 = 1 → almost no signals)
    const e = q.tr_ma === 'SMA' ? I.sma(m5.map(k => k.close), q.tr_m5_ema) : I.ema(m5.map(k => k.close), q.tr_m5_ema), a = I.atr(m5, 14);
    const sl = j => (e[j] == null || e[j - B] == null || !(a[j] > 0)) ? null : (e[j] - e[j - B]) / a[j] * 100;
    const s1 = sl(n), s0 = sl(n - 1); if (s1 == null || s0 == null) return null;
    const d = s1 >= lim ? 1 : s1 <= -lim ? -1 : 0; if (!d || s0 * d >= lim) return null; // crossed the threshold on this candle
    if (d > 0 ? !q.tr_buy : !q.tr_sell) return null;
    // 20.11.2026 (user): only the FIRST strong slope after the MA turned. Leg = candles since the MA last changed direction;
    // if the slope already reached the threshold earlier in this leg, this is a later wobble mid-trend → no signal.
    let t = n; while (t > n - 300 && e[t - 1] != null && Math.sign(e[t] - e[t - 1]) === d) t--;
    for (let j = t + 1; j < n; j++) { const v = sl(j); if (v != null && v * d >= lim) return null; }
    if (p.es_side !== false && (m5[n].close - e[n]) * d <= 0) return null; // price on the move's side of the line
    if (q.tr_adx) { const ad = I.adx(m5, q.tr_adx_period)[n]; if (!ad || ad.adx < q.tr_adx || (ad.pdi - ad.mdi) * d <= 0) return null; }
    const f = q.tr_fresh; if (f && Math.abs(m5[n].close - e[n]) > f * a[n]) return null;
    const TF = 'M' + tm, nm = q.tr_ma + ' ' + q.tr_m5_ema, v = Math.abs(s1).toFixed(0);
    return Object.assign(sig(d, Math.min(99, Math.round(65 + Math.abs(s1) / 4)), L(`начало движения: ${nm} на ${TF} наклонилась ${d > 0 ? 'вверх' : 'вниз'} на ${v} %`, `Bewegungsbeginn: ${nm} auf ${TF} neigt sich ${d > 0 ? 'nach oben' : 'nach unten'} um ${v} %`, `move start: ${nm} on ${TF} sloped ${d > 0 ? 'up' : 'down'} by ${v} %`)), { noFlip: true, bar: m5[n].time });
  },
  // Candle series with the trend (user 19.11.2026): three isolated modes, each with its own TF, expiry, CALL/PUT, filters.
  // Two modes giving opposite directions on one candle = no signal.
  n_run(x, p) {
    // Saw filter (user 19.11.2026: signal came while candles alternate red/green): share of colour changes over the last
    // rs_chaos_n candles on M1 and on M5 must not exceed rs_chaos (0 = off).
    const ch = p.rs_chaos_on === false ? 0 : Number(p.rs_chaos) || 0;
    if (ch > 0) {
      const n = Math.max(5, Number(p.rs_chaos_n) || 12);
      const share = c => { if (!c || c.length < n + 1) return 0; let k = 0; for (let j = c.length - n + 1; j < c.length; j++) { const a = dirK(c[j]), b = dirK(c[j - 1]); if (a && b && a !== b) k++; } return k / (n - 1); };
      const m5 = x.ctx && x.ctx.M5 && x.ctx.M5.length > n ? x.ctx.M5 : I.resample(x.c, 5, false);
      if (share(x.c) > ch || share(m5) > ch) return null;
    }
    const out = [];
    if (p.rs_m_run !== false) { const r = runSeries(x, p); if (r) out.push(r); }
    if (p.rs_m_zone) { const r = runZone(x, p); if (r) out.push(r); }
    if (p.rs_m_pull) { const r = runPull(x, p); if (r) out.push(r); }
    if (!out.length) return null;
    if (out.some(r => r.dir !== out[0].dir)) return null;
    return out[0];
  },
  // Reversal after an impulse (pin bar), user 19.11.2026. Early mode: the forming candle in its last pn_early s (server time).
  // 23.11.2026 (user): Tweezers as a strategy (same rule as the pattern radar). Candle 1 in the move, candle 2 of the other colour with
  // the same high (top) / low (bottom) within tw_tol ATR, at the extreme of the last tw_ext candles -> signal against candle 1.
  // Early: in the last tw_early s of candle 2 it is checked as if it closed now (may not confirm). Optional higher-TF trend filter (EMA 9/21).
  // 24.11.2026 (user): MA cross 2/5 on M2 = entry trigger; direction confirmed by the same MAs (fast above/below slow) on M5 and M15,
  // each switchable. Only closed candles. History 16.7 days OTC: ~50 % at 2/4/6 min with any combination – no proven edge.
  n_macross(x, p) {
    // 26.11.2026 (user): BOTH = NEW and CLASSIC at once – NEW first (stricter, earlier), else CLASSIC; one signal per trigger candle.
    if (p.ma_mode === 'BOTH') return S.n_macross(x, { ...p, ma_mode: 'NEW' }) || S.n_macross(x, { ...p, ma_mode: 'CLASSIC' });
    const now = serverNow(), m1 = x.c; if (!m1 || m1.length < 60) return null;
    const closed = m1.filter(z => z.time + 60 <= now), F = Math.max(1, Number(p.ma_fast) || 2), SL = Math.max(F + 1, Number(p.ma_slow) || 5), TY = p.ma_type === 'SMA' ? 'SMA' : 'EMA';
    // 26.11.2026 (user): one setting – the strategy's timeframe (M2) is the search TF; M2/M5/M15 are built exactly from M1 (2/5/15 whole minutes from the TF boundary, like the terminal).
    const tf = parseInt(String((x.userTf && x.userTf[0] === 'M' ? x.userTf : null) || p.ma_tf || 'M2').slice(1), 10) || 2;
    const side = (c, i) => { const cl = c.map(z => z.close), f = I.ma(cl, F, TY), s = I.ma(cl, SL, TY); const k = i < 0 ? cl.length + i : i; return f[k] > s[k] ? 1 : f[k] < s[k] ? -1 : 0; };
    // 26.11.2026 (user, experiment): ma_early s before the cross candle closes – the forming trigger candle is checked as if it
    // closed now (built from the live M1 incl. the forming minute). May not confirm at the close. 0 = only closed candles.
    // 26.11.2026 (user): ma_mode CLASSIC = the first version (24.11) for comparison – only the trigger cross + the switchable
    // higher-TF filters; no early signal, no candle colour / size / gap check, entry as then (next minute).
    const classic = p.ma_mode === 'CLASSIC';
    const early = classic ? 0 : Math.max(0, Number(p.ma_early) || 0); let c2 = null, left = 0;
    if (early > 0) { const lv = I.resample(m1, tf, true), lk = lv && lv[lv.length - 1];
      if (lk && lk.time + tf * 60 > now) { left = lk.time + tf * 60 - now; if (left <= early) c2 = lv; } }
    if (!c2) { c2 = I.resample(closed, tf); left = 0; }
    if (!c2 || c2.length < SL + 3) return null;
    const a = side(c2, -1), b = side(c2, -2); if (!a || !b || a === b) return null; const d = a;
    if (d > 0 ? p.ma_buy === false : p.ma_sell === false) return null;
    // 28.11.2026 (user): ma_trade TREND / FLAT / ALL – market state on the strategy TF by ADX(14): ADX >= ma_adx = trend, below = sideways.
    const MT = p.ma_trade || 'ALL'; if (MT !== 'ALL') { const ax = I.adx(c2, 14), av = ax[ax.length - 1]; if (!av) return null; const isTr = av.adx >= (Number(p.ma_adx) || 20); if (MT === 'TREND' ? !isTr : isTr) return null; }
    // 26.11.2026 (user): M2 is the trigger – the closed cross candle itself must be in the signal colour (green for CALL, red for PUT).
    // 26.11.2026 (user, AUD/USD 16:20): a near-doji (+0.3 pip) gave a 0.07-pip "cross" inside an M2 downtrend. A real turn:
    // the cross candle's body >= ma_body ATR(14) of the trigger TF and the fast MA clearly above/below the slow (>= 0.1 ATR).
    if (!classic) { const k = c2[c2.length - 1], at = I.atr(c2, 14)[c2.length - 1], cl = c2.map(z => z.close), fm = I.ma(cl, F, TY), sm = I.ma(cl, SL, TY), n = cl.length - 1;
      if (!(d * (k.close - k.open) > 0)) return null;
      if (at > 0 && (Math.abs(k.close - k.open) < (Number(p.ma_body) || 0) * at || d * (fm[n] - sm[n]) < 0.1 * at)) return null; }
    // 26.11.2026 (user): two switchable filters on the trigger TF (both modes). Saw: over the last ma_saw_n candles the price must
    // have gone at least ma_saw % of its path in a straight line (|net| / sum of bodies). ATR: ATR(14) now >= ma_atr x its own
    // average of the last 50 candles (a live market, not a sleeping one – relative to the pair itself).
    if (p.ma_saw_on) { const N = Math.max(3, Number(p.ma_saw_n) || 6), q = c2.slice(-N), path = q.reduce((t, k) => t + Math.abs(k.close - k.open), 0);
      const eff = path > 0 ? 100 * Math.abs(q[q.length - 1].close - q[0].open) / path : 0; if (eff < (Number(p.ma_saw) || 35)) return null; }
    if (p.ma_atr_on) { const at = I.atr(c2, 14), n = at.length - 1; let sm = 0, k = 0; for (let j = Math.max(0, n - 49); j <= n; j++) if (at[j] > 0) { sm += at[j]; k++; }
      if (!(at[n] > 0) || !k || at[n] < (Number(p.ma_atr) || 0.8) * sm / k) return null; }
    // 24.11.2026 (user, off by default): history 16.8 d OTC – both rules together at 2 min 54 / 55 % (~93/day), not proven.
    if (p.ma_prev) { const pc = c2[c2.length - 2]; if (!pc || (pc.close - pc.open) * d <= 0) return null; } // a candle of the signal colour right before the cross candle
    // 27.11.2026 (user): «Разворот M15 пропускать» – no signal when M15 turned to the signal side only on its last closed candle
    // (history: those were the weakest, 48 / 47 %; ~18 % of the signals).
    if (p.ma_m15ok) { const h = I.resample(closed, 15); if (!h || h.length < SL + 4) return null; const n15 = h.length - 1; if (side(h, n15) === d && side(h, n15 - 1) !== d) return null; }
    if (p.ma_m15age) { const h = I.resample(closed, 15); if (!h || h.length < SL + 6) return null; let age = 0; for (let k = h.length - 1; k >= SL + 1 && side(h, k) === d; k--) age++; if (age < 2 || age > 3) return null; } // M15 in the signal direction for 2–3 candles
    // 29.11.2026 (user): RSI filter on the trigger TF (cross candle, both modes): CALL only if mid <= RSI <= max, PUT only if 100-max <= RSI <= 100-mid.
    // 06.12.2026 (user: tiny candles in a sleepy flat give useless crosses): candle size of the market = ATR(14) of the closed
    // M1 candles in % of the price; no signal below ma_vol_min or above ma_vol_max (0 = off). History (10 days OTC, 838 signals):
    // the smallest fifth was not worse (49 %), the largest fifth the worst (43.5 %) – so both bounds are offered.
    { const vmin = Number(p.ma_vol_min) || 0, vmax = Number(p.ma_vol_max) || 0;
      if (vmin > 0 || vmax > 0) { const at = I.atr(closed, 14), av = at[at.length - 1], px = closed[closed.length - 1].close, v = av > 0 && px > 0 ? 100 * av / px : 0;
        if (vmin > 0 && v < vmin) return null; if (vmax > 0 && v > vmax) return null; } }
    let rsiTxt = '';
    if (p.ma_rsi) { const n = Math.max(2, Number(p.ma_rsi_n) || 14), r = I.rsi(c2.map(z => z.close), n)[c2.length - 1]; if (r == null) return null;
      const mid = Number(p.ma_rsi_mid ?? 50), mx = Number(p.ma_rsi_max) || 100, v = d > 0 ? r : 100 - r; if (v < mid || v > mx) return null; rsiTxt = `RSI ${Math.round(r)}`; }
    const conf = [], htf = {}; // 24.11.2026 (user): M15 (and M5) direction shown on the card even when its confirmation is off
    // 26.11.2026 (user): filters = the other TFs of M2 / M5 / M15 (the trigger TF itself is never a filter), each switchable.
    for (const [on, tm] of [[p.ma_m2f !== false, 2], [p.ma_m5 !== false, 5], [p.ma_m15 !== false, 15]].filter(z => z[1] !== tf)) { const h = I.resample(closed, tm), sd = h && h.length >= SL + 2 ? side(h, -1) : 0; htf['M' + tm] = sd; if (!on) continue;
      if (!sd || sd !== d) return null; conf.push('M' + tm); }
    const txt = L(`${left > 0 ? `⏰ за ${Math.round(left)} с до закрытия: ` : ''}пересечение ${TY} ${F}/${SL} на M${tf} ${d > 0 ? 'вверх' : 'вниз'}${conf.length ? ', ' + conf.join(' и ') + ' в ту же сторону' : ''}${rsiTxt ? ', ' + rsiTxt : ''}`,
      `${TY} ${F}/${SL} Kreuzung auf M${tf}${conf.length ? ', ' + conf.join('+') + ' gleich' : ''}${rsiTxt ? ', ' + rsiTxt : ''}`, `${TY} ${F}/${SL} cross on M${tf}${conf.length ? ', ' + conf.join('+') + ' agree' : ''}${rsiTxt ? ', ' + rsiTxt : ''}`);
    // 26.11.2026 (user): enter right at the close of the cross candle, not a minute later in the middle of the next M2 candle
    // (the price often turned back during that minute). A cross candle that closed more than 20 s ago is no longer offered.
    if (classic) return Object.assign(sig(d, 85, txt), { htf, classic: true, noFlip: true, bar: c2[c2.length - 1].time, tfLabel: 'M' + tf, expiry: Number(p.expiry) || 120 });
    const ent = c2[c2.length - 1].time + tf * 60; if (now - ent > 20) return null;
    return Object.assign(sig(d, 85, txt), { htf, noFlip: true, bar: c2[c2.length - 1].time, entry: ent, tfLabel: 'M' + tf, expiry: Number(p.expiry) || 120 });
  },
  // 26.11.2026 (user): Stochastic %K / %D cross only in the extreme zones (default 90 / 10) on the strategy TF, built exactly from
  // closed M1. %K crosses down through %D with both above st_hi = PUT; up with both below st_lo = CALL. Entry at the close of
  // that candle; a cross candle that closed more than 20 s ago is no longer offered. No other filters. Not a success probability.
  n_stochx(x, p) {
    const now = serverNow(), m1 = x.c; if (!m1 || m1.length < 60) return null;
    const closed = m1.filter(z => z.time + 60 <= now), tf = parseInt(String((x.userTf && x.userTf[0] === 'M' ? x.userTf : null) || 'M2').slice(1), 10) || 2;
    const K = Math.max(2, Number(p.st_k) || 14), KS = Math.max(1, Number(p.st_ks) || 3), DS = Math.max(1, Number(p.st_d) || 3), HI = Number(p.st_hi) || 90, LO = Number(p.st_lo) || 10;
    const c = tf === 1 ? closed : I.resample(closed, tf); if (!c || c.length < K + KS + DS + 3) return null;
    const st = I.stoch(c, K, KS, DS), N = c.length - 1;
    const sAt = n => { // stochastic extreme-zone signal on candle n (0 = none)
    const k0 = st.k[n - 1], k1 = st.k[n], d0 = st.d[n - 1], d1 = st.d[n];
    if ([k0, k1, d0, d1].some(v => v == null)) return 0;
    let d = 0; const SZ = p.st_strict !== false; // strict zone switch (26.11.2026)
    // 26.11.2026 (user: signal came while the Stochastic was still falling): st_confirm = wait for the turn – the cross happened on
    // the previous candle in the zone, and on this closed candle %K is still beyond %D and BOTH lines turned (D rises for CALL).
    if (p.st_confirm !== false) {
      if (n < 2) return 0; const k2 = st.k[n - 2], d2 = st.d[n - 2]; if (k2 == null || d2 == null) return 0;
      // 26.11.2026 (user: zone must be strict): the cross itself – both lines before AND on the cross candle – lies beyond HI / LO.
      if (k2 >= d2 && k0 < d0 && Math.min(k2, d2, ...(SZ ? [k0, d0] : [])) >= HI && k1 < d1 && k1 < k0 && d1 < d0) d = -1;
      else if (k2 <= d2 && k0 > d0 && Math.max(k2, d2, ...(SZ ? [k0, d0] : [])) <= LO && k1 > d1 && k1 > k0 && d1 > d0) d = 1;
    } else if (k0 >= d0 && k1 < d1 && Math.min(k0, d0, ...(SZ ? [k1, d1] : [])) >= HI) d = -1;
    else if (k0 <= d0 && k1 > d1 && Math.max(k0, d0, ...(SZ ? [k1, d1] : [])) <= LO) d = 1;
    if (!d || (d > 0 ? p.st_buy === false : p.st_sell === false)) return 0;
    // 26.11.2026 (user): st_engulf = the signal candle must also be an engulfing candle in the signal direction (its body covers the
    // previous opposite-colour body: CALL – green after red, open <= prev close and close >= prev open; PUT mirrored).
    if (p.st_engulf !== false) { const a = c[n - 1], b = c[n], ba = a.close - a.open, bb = b.close - b.open;
      if (!(d * bb > 0 && d * ba < 0 && Math.abs(bb) >= Math.abs(ba) && (d > 0 ? b.open <= a.close && b.close >= a.open : b.open >= a.close && b.close <= a.open))) return 0; }
    return d; };
    // 27.11.2026 (user): st_macd = confirm by MACD (st_mf/st_ms/st_mg, 8/21/5): the signal comes on the candle where the MACD
    // histogram crosses zero in the signal direction (= MACD line crosses its signal line; above zero / green for CALL), and the
    // stochastic extreme-zone signal happened on this candle or up to st_mwin candles before.
    let n = N, d = 0, ago = 0;
    // 30.11.2026 (user): two separate MACD options. st_mzero = histogram crosses zero (as Pocket Option draws it: the MACD line
    // fast − slow EMA as bars); st_mcross = MACD line crosses its signal line. Both on = both events within st_mwin candles, the
    // later one on this candle. Both off with st_macd on = the old rule (line × signal).
    let mzero = '', mcross = '';
    if (p.st_macd) { const M = I.macd(c.map(z => z.close), Number(p.st_mf) || 8, Number(p.st_ms) || 21, Number(p.st_mg) || 5), W = Math.max(1, Number(p.st_mwin) || 5);
      const zc = j => { const a = M.line[j - 1], b = M.line[j]; return a != null && b != null ? (a <= 0 && b > 0 ? 1 : a >= 0 && b < 0 ? -1 : 0) : 0; };
      const lc = j => { const a = M.hist[j - 1], b = M.hist[j]; return a != null && b != null ? (a <= 0 && b > 0 ? 1 : a >= 0 && b < 0 ? -1 : 0) : 0; };
      const useZ = !!p.st_mzero, useC = p.st_mcross !== false || !useZ, ev = [...(useZ ? [zc] : []), ...(useC ? [lc] : [])];
      const md = ev.map(e => e(N)).find(v => v) || 0; if (!md) return null; // an enabled MACD event on this candle
      const last = e => { for (let j = N; j >= Math.max(1, N - W + 1); j--) { const v = e(j); if (v === md) return N - j; if (v === -md) return -1; } return -1; };
      const ag = ev.map(last); if (ag.some(v => v < 0)) return null; // every enabled event in the signal direction within W candles
      if (useZ) mzero = ag[0] ? ` (${ag[0]} св. назад)` : ''; if (useC) mcross = ag[useZ ? 1 : 0] ? ` (${ag[useZ ? 1 : 0]} св. назад)` : '';
      mzero = useZ ? 'гистограмма пересекла ноль' + mzero : ''; mcross = useC ? 'линии MACD пересеклись' + mcross : ''; for (let j = N; j >= Math.max(3, N - W + 1); j--) { const v = sAt(j); if (v === md) { d = v; ago = N - j; break; } if (v === -md) break; }
    } else d = sAt(N);
    if (!d) return null; const k1 = st.k[N], d1 = st.d[N];
    const ent = c[n].time + tf * 60; if (now - ent > 20) return null;
    const txt = L(`Стохастик ${K}/${KS}/${DS} на M${tf}: %K пересёк %D ${d > 0 ? `вверх ниже ${LO}` : `вниз выше ${HI}`}${p.st_confirm !== false ? ', обе линии повернули' : ''}${p.st_engulf !== false ? ', свеча поглощения' : ''}${p.st_macd ? `, MACD ${Number(p.st_mf) || 8}/${Number(p.st_ms) || 21}/${Number(p.st_mg) || 5} ${d > 0 ? 'вверх' : 'вниз'}: ${[mzero, mcross].filter(Boolean).join(' и ')}${ago ? ` (стохастик ${ago} св. назад)` : ''}` : ''} (K ${k1.toFixed(0)}, D ${d1.toFixed(0)}) → ${d > 0 ? 'вверх' : 'вниз'}`,
      `Stochastik M${tf}: %K kreuzt %D ${d > 0 ? 'nach oben unter ' + LO : 'nach unten über ' + HI}`, `Stochastic M${tf}: %K crossed %D ${d > 0 ? 'up below ' + LO : 'down above ' + HI}`);
    return Object.assign(sig(d, 85, txt), { noFlip: true, bar: c[n].time, entry: ent, tfLabel: 'M' + tf, expiry: Number(p.expiry) || 120 });
  },
  // 27.11.2026 (user): Alligator cross. SMMA of the median price: jaw 13 shift 8, teeth 8 shift 5, lips 5 shift 3 (editable).
  // WAKE = lips cross teeth on the closed candle while teeth are already on the same side of the jaw (lines fan out);
  // LT = lips cross teeth, jaw ignored. TF = the strategy's chosen TF (built from M1).
  n_alligator(x, p) {
    const now = serverNow(), m1 = x.c; if (!m1 || m1.length < 60) return null;
    const closed = m1.filter(z => z.time + 60 <= now), tf = parseInt(String((x.userTf && x.userTf[0] === 'M' ? x.userTf : null) || 'M1').slice(1), 10) || 1;
    const c = tf === 1 ? closed : I.resample(closed, tf); const n = c.length - 1;
    const JL = Math.max(2, +p.al_jaw || 13), JS = Math.max(0, +p.al_jaw_s || 8), TL = Math.max(2, +p.al_teeth || 8), TS = Math.max(0, +p.al_teeth_s || 5), LL = Math.max(1, +p.al_lips || 5), LS = Math.max(0, +p.al_lips_s || 3);
    if (n < JL + JS + 5) return null;
    const smma = (v, len) => { const o = Array(v.length).fill(null); let s = 0; for (let i = 0; i < v.length; i++) { if (i < len) { s += v[i]; if (i === len - 1) o[i] = s / len; } else o[i] = (o[i - 1] * (len - 1) + v[i]) / len; } return o; };
    const med = c.map(k => (k.high + k.low) / 2), J = smma(med, JL), T = smma(med, TL), Lp = smma(med, LL);
    const at = (a, sh, i) => a[i - sh], j1 = at(J, JS, n), t0 = at(T, TS, n - 1), t1 = at(T, TS, n), l0 = at(Lp, LS, n - 1), l1 = at(Lp, LS, n);
    if ([j1, t0, t1, l0, l1].some(v => v == null)) return null;
    const cr = l0 <= t0 && l1 > t1 ? 1 : l0 >= t0 && l1 < t1 ? -1 : 0; if (!cr) return null;
    if ((p.al_mode || 'WAKE') === 'WAKE' && (t1 - j1) * cr <= 0) return null;
    const d = cr; if (d > 0 ? p.al_buy === false : p.al_sell === false) return null;
    const txt = L(`аллигатор на M${tf}: губы пересекли зубы ${d > 0 ? 'вверх' : 'вниз'}${(p.al_mode || 'WAKE') === 'WAKE' ? ', линии раскрываются' : ''} → ${d > 0 ? 'вверх' : 'вниз'}`,
      `Alligator M${tf}: Lippen kreuzen Zähne ${d > 0 ? 'nach oben' : 'nach unten'}`, `Alligator M${tf}: lips crossed teeth ${d > 0 ? 'up' : 'down'}`);
    return Object.assign(sig(d, 85, txt), { noFlip: true, bar: c[n].time, tf: 'M' + tf, expiry: Number(p.expiry) || 120 });
  },
  // 28.11.2026 (user): Alligator leaving a narrow range. Before: af_n candles in a narrow range (high-low of them <= af_rng x the
  // average candle range of the 100 candles before) with the Alligator asleep (lines tangled / not fanned on >= af_sleep % of those
  // candles). Now: the first candle where the lines open in one direction (lips > teeth > jaw for CALL, the reverse for PUT),
  // optionally the close beyond the range (af_brk) and a candle of the signal colour (af_col). Not a success probability.
  // 02.12.2026 (user, screener): signal when the chosen moving averages (default MA10, MA20, MA50) all point the same way –
  // price on their side (strict: and each MA sloping that way) – on M1 and M5, and on M15 if sm_m15. Scores from the screener
  // (src/screener.js maScore). Fires once when the picture lines up (not again while it holds). Closed candles only.
  // M5/M15 = own M5/M15 history (ctx) with the tail rebuilt from M1, or M1 resampled when no history yet. Not backtested (user).
  n_scrma(x, p) {
    const now = serverNow(), m1 = x.c ? x.c.filter(z => z.time + 60 <= now) : null; if (!m1 || m1.length < 110) return null;
    const mas = [[p.sm_ma10 !== false, 10], [p.sm_ma20 !== false, 20], [p.sm_ma50 !== false, 50], [!!p.sm_ma100, 100]].filter(z => z[0]).map(z => z[1]);
    if (!mas.length) return null;
    const tfc = m => { const h = x.ctx && x.ctx['M' + m]; if (!h || h.length < 30) return I.resample(m1, m, true);
      const sec = m * 60, cut = Math.ceil(m1[0].time / sec) * sec, tail = I.resample(m1.filter(k => k.time >= cut), m, true);
      return h.some(k => k.time % sec) ? h : [...h.filter(k => k.time < cut), ...tail]; };
    // 02.12.2026 (user): every timeframe has its own switch (M1, M5, M15, M30, H1) – e.g. M1+M5 only, or up to H1.
    const on = [[p.sm_m1 !== false, 1], [p.sm_m5 !== false, 5], [p.sm_m15 !== false, 15], [!!p.sm_m30, 30], [!!p.sm_h1, 60], [!!p.sm_h4, 240], [!!p.sm_d1, 1440]].filter(z => z[0]).map(z => z[1]);
    if (!on.length) return null;
    const need = p.sm_strict ? 2 : 1, tfs = on.map(m => [m, m === 1 ? m1 : tfc(m)]);
    const sideOf = c => { let d = 0; for (const n of mas) { const v = SCR.maScore(c, n); if (v == null || Math.abs(v) < need) return 0; const sd = Math.sign(v); if (d && sd !== d) return 0; d = sd; } return d; };
    let d = 0; for (const [, c] of tfs) { const sd = sideOf(c); if (!sd || (d && sd !== d)) { d = 0; break; } d = sd; }
    const key = x.asset || '?', was = SCRMA_LAST.get(key); SCRMA_LAST.set(key, d);
    if (!d || was === d) return null; // only when it lines up
    if (d > 0 ? p.sm_buy === false : p.sm_sell === false) return null;
    const lst = mas.map(n => 'MA' + n).join('/'), tl = tfs.map(t => t[0] === 60 ? 'H1' : t[0] === 240 ? 'H4' : t[0] === 1440 ? 'D1' : 'M' + t[0]).join(', ');
    const txt = L(`${lst} ${d > 0 ? 'вверх' : 'вниз'} на ${tl}${p.sm_strict ? ' (и наклон MA)' : ''}`, `${lst} ${d > 0 ? 'aufwärts' : 'abwärts'} auf ${tl}`, `${lst} ${d > 0 ? 'up' : 'down'} on ${tl}`);
    return Object.assign(sig(d, 85, txt), { noFlip: true, bar: m1[m1.length - 1].time, expiry: Number(p.expiry) || 120 });
  },
  n_algflat(x, p) {
    const now = serverNow(), m1 = x.c; if (!m1 || m1.length < 60) return null;
    const closed = m1.filter(z => z.time + 60 <= now), tf = parseInt(String((x.userTf && x.userTf[0] === 'M' ? x.userTf : null) || 'M1').slice(1), 10) || 1;
    const c = tf === 1 ? closed : I.resample(closed, tf); if (!c) return null; const n = c.length - 1;
    const JL = Math.max(2, +p.af_jaw || 13), JS = Math.max(0, +p.af_jaw_s || 8), TL = Math.max(2, +p.af_teeth || 8), TS = Math.max(0, +p.af_teeth_s || 5), LL = Math.max(1, +p.af_lips || 5), LS = Math.max(0, +p.af_lips_s || 3);
    const N = Math.max(4, +p.af_n || 12); if (n < N + JL + JS + 30) return null;
    const smma = (v, len) => { const o = Array(v.length).fill(null); let s = 0; for (let i = 0; i < v.length; i++) { if (i < len) { s += v[i]; if (i === len - 1) o[i] = s / len; } else o[i] = (o[i - 1] * (len - 1) + v[i]) / len; } return o; };
    const med = c.map(k => (k.high + k.low) / 2), J = smma(med, JL), T = smma(med, TL), Lp = smma(med, LL);
    const fan = i => { const j = J[i - JS], t = T[i - TS], l = Lp[i - LS]; if (j == null || t == null || l == null) return null; return l > t && t > j ? 1 : l < t && t < j ? -1 : 0; };
    const d = fan(n), f0 = fan(n - 1); if (!d || f0 == null || f0 === d) return null;
    if (d > 0 ? p.af_buy === false : p.af_sell === false) return null;
    const fl = c.slice(n - N, n); let hi = -Infinity, lo = Infinity; for (const k of fl) { hi = Math.max(hi, k.high); lo = Math.min(lo, k.low); }
    const base = c.slice(Math.max(0, n - N - 100), n - N), avg = base.reduce((t, k) => t + (k.high - k.low), 0) / Math.max(1, base.length); if (!(avg > 0)) return null;
    // 28.11.2026 (user): af_flat off = every first opening of the Alligator (not only after a narrow range); a narrow range before is then only named on the card.
    const R = (hi - lo) / avg; let sl = 0; for (let i = n - N; i < n; i++) if (!fan(i)) sl++;
    const isFlat = R <= (Number(p.af_rng) || 3) && 100 * sl / N >= (p.af_sleep == null ? 60 : +p.af_sleep), onlyFlat = p.af_flat !== false;
    if (onlyFlat && !isFlat) return null;
    const k = c[n]; if (p.af_col !== false && !((k.close - k.open) * d > 0)) return null;
    // 28.11.2026 (user): too late entries – af_far: no signal when the close is already more than af_far ATR(14) beyond the jaw;
    // af_zone: no CALL when Stochastic 14/3/3 >= af_zone or Williams %R(14) >= -(100 - af_zone), PUT mirrored. 0 = off.
    const FAR = p.af_far == null ? 1.5 : +p.af_far, ZN = p.af_zone == null ? 80 : +p.af_zone;
    if (FAR > 0) { const at = I.atr(c, 14)[n], jv = J[n - JS]; if (at > 0 && jv != null && (k.close - jv) * d > FAR * at) return null; }
    if (ZN > 0) { const sk = I.stoch(c, 14, 3, 3).k[n]; let hh = -Infinity, ll = Infinity; for (let j = n - 13; j <= n; j++) { hh = Math.max(hh, c[j].high); ll = Math.min(ll, c[j].low); }
      const wr = hh > ll ? -100 * (hh - k.close) / (hh - ll) : -50;
      if (d > 0 ? (sk != null && sk >= ZN) || wr >= -(100 - ZN) : (sk != null && sk <= 100 - ZN) || wr <= -ZN) return null; }
    if (onlyFlat && p.af_brk !== false && !(d > 0 ? k.close > hi : k.close < lo)) return null;
    const txt = L(`аллигатор на M${tf} раскрылся ${d > 0 ? 'вверх' : 'вниз'}${isFlat ? ` после узкого флэта ${N} свечей (диапазон ${R.toFixed(1)} ср. свечи)` : ''}${onlyFlat && p.af_brk !== false ? ', закрытие за границей флэта' : ''}`,
      `Alligator M${tf} öffnet ${d > 0 ? 'nach oben' : 'nach unten'} nach engem Seitwärtsmarkt`, `Alligator M${tf} opens ${d > 0 ? 'up' : 'down'} after a narrow range`);
    return Object.assign(sig(d, 85, txt), { noFlip: true, bar: k.time, tf: 'M' + tf, expiry: Number(p.expiry) || 120 });
  },
  // 28.11.2026 (user, YouTube video): M1 candles, 2 min expiry. Signal on the candle where MACD (kt_mf/kt_ms/kt_mg = 11/12/8) line
  // crosses its signal line (within kt_win candles), when also: the last kt_cnd closed candles have the signal colour, Williams %R
  // (kt_wr = 11) is in the neutral zone (between -kt_wr_lo and -kt_wr_hi, i.e. -80…-20), and the latest confirmed fractal points the
  // direction (a low fractal = below the candles for CALL, a high fractal for PUT; not older than kt_frw candles). Not a success probability.
  n_katy(x, p) {
    const now = serverNow(), m1 = x.c; if (!m1 || m1.length < 60) return null;
    const closed = m1.filter(z => z.time + 60 <= now), tf = parseInt(String((x.userTf && x.userTf[0] === 'M' ? x.userTf : null) || 'M1').slice(1), 10) || 1;
    const c = tf === 1 ? closed : I.resample(closed, tf); if (!c || c.length < 40) return null; const n = c.length - 1;
    const mc = I.macd(c.map(z => z.close), Math.max(1, +p.kt_mf || 11), Math.max(2, +p.kt_ms || 12), Math.max(1, +p.kt_mg || 8)).hist;
    // 28.11.2026 (user): MACD cross enters too late – trigger switchable: Stochastic kt_sk/kt_sks/kt_sd (14/3/3) %K × %D on the last
    // candle (kt_st_on) and / or MACD (kt_macd_on). Both on = the Stochastic cross is the trigger, MACD only has to be on the same
    // side (line above / below its signal). Only MACD on = the MACD cross is the trigger. Both off = no signal.
    const W = Math.max(1, +p.kt_win || 1), stOn = p.kt_st_on !== false, mOn = p.kt_macd_on === true; let d = 0, trig = '';
    const mX = () => { for (let j = n; j > n - W && j > 0; j--) { const h0 = mc[j - 1], h1 = mc[j]; if (h0 == null || h1 == null) continue; if (h0 <= 0 && h1 > 0) return 1; if (h0 >= 0 && h1 < 0) return -1; } return 0; };
    if (stOn) { const st = I.stoch(c, Math.max(2, +p.kt_sk || 14), Math.max(1, +p.kt_sks || 3), Math.max(1, +p.kt_sd || 3)), k0 = st.k[n - 1], k1 = st.k[n], d0 = st.d[n - 1], d1 = st.d[n];
      if ([k0, k1, d0, d1].some(v => v == null)) return null; d = k0 <= d0 && k1 > d1 ? 1 : k0 >= d0 && k1 < d1 ? -1 : 0; if (!d) return null;
      trig = `стохастик ${+p.kt_sk || 14}/${+p.kt_sks || 3}/${+p.kt_sd || 3} пересечение ${d > 0 ? 'вверх' : 'вниз'} (K ${k1.toFixed(0)})`;
      if (mOn) { if (mc[n] == null || mc[n] * d <= 0) return null; trig += `, MACD ${d > 0 ? 'выше' : 'ниже'} сигнальной`; } }
    else if (mOn) { d = mX(); if (!d || (d > 0 ? mc[n] <= 0 : mc[n] >= 0)) return null; trig = `MACD ${+p.kt_mf || 11}/${+p.kt_ms || 12}/${+p.kt_mg || 8} пересечение ${d > 0 ? 'вверх' : 'вниз'}`; }
    else return null;
    if (d > 0 ? p.kt_buy === false : p.kt_sell === false) return null;
    const CN = Math.max(0, +p.kt_cnd || 0); for (let j = n; j > n - CN; j--) if (!((c[j].close - c[j].open) * d > 0)) return null;
    const WN = Math.max(2, +p.kt_wr || 11); let hh = -Infinity, ll = Infinity; for (let j = n - WN + 1; j <= n; j++) { hh = Math.max(hh, c[j].high); ll = Math.min(ll, c[j].low); }
    const wr = hh > ll ? -100 * (hh - c[n].close) / (hh - ll) : -50; const WH = p.kt_wr_hi == null ? 20 : +p.kt_wr_hi, WL = p.kt_wr_lo == null ? 80 : +p.kt_wr_lo;
    if (wr > -WH || wr < -WL) return null;
    let frTxt = '';
    // 28.11.2026 (user): as in the video – the signal only on the 2nd or 3rd candle after the fractal candle (a fractal is confirmed
    // 2 candles later), so: a fractal of the signal side (low for CALL, high for PUT) whose candle is 2…kt_frw (3) candles back.
    if (p.kt_fr !== false) { const MX = Math.max(2, +p.kt_frw || 3), q = c.slice(-(MX + 3)), fr = I.fractals(q).filter(f => f.type === (d > 0 ? 'low' : 'high'));
      const f = fr.filter(z => { const ag = q.length - 1 - z.i; return ag >= 2 && ag <= MX; }).pop(); if (!f) return null;
      frTxt = `, фрактал ${d > 0 ? 'снизу' : 'сверху'} ${q.length - 1 - f.i} св. назад`; }
    const txt = L(`${trig} на M${tf}${CN ? `, ${CN} ${d > 0 ? 'зелёные' : 'красные'} свечи` : ''}, Williams %R ${wr.toFixed(0)} (нейтрально)${frTxt}`,
      `MACD-Kreuzung ${d > 0 ? 'nach oben' : 'nach unten'}, Williams %R ${wr.toFixed(0)}`, `MACD cross ${d > 0 ? 'up' : 'down'}, Williams %R ${wr.toFixed(0)}`);
    return Object.assign(sig(d, 85, txt), { noFlip: true, bar: c[n].time, tf: 'M' + tf, expiry: Number(p.expiry) || 120 });
  },
  // 27.11.2026 (user): range edge, regular Forex pairs only (never OTC). Price in the top / bottom fx_zone of the M15 range of the
  // last fx_rng hours, M5 stochastic 14/3/3 beyond fx_st / 100-fx_st, M1 trigger = reversal candle (2 one way, 1 back) or tweezer
  // (0.2 ATR) pointing back into the range -> signal towards the middle. Hours local UTC+1. History OANDA 1 year, 10 pairs:
  // best hours + pairs + stoch 90/10, 15 min: 57.0 % (chosen) / 55.4 % (check half), ~10 a day.
  n_fxedge(x, p) {
    const isOtc = x.otc || /_otc$/i.test(String(x.asset || '')); if (isOtc && !p.fx_otc) return null; // 27.11.2026 (user): OTC only as an experiment (fx_otc)
    const now = serverNow(), m1 = (x.c || []).filter(z => z.time + 60 <= now); if (m1.length < 30) return null;
    const sym = String(x.asset || '').replace(/_otc$/i, '').replace(/[^A-Z]/gi, '').toUpperCase();
    if ((p.fx_pairs || 'BEST') === 'BEST' && !isOtc && !['EURUSD', 'GBPUSD', 'GBPJPY', 'USDJPY', 'EURGBP'].includes(sym)) return null;
    const n = m1.length - 1, k = m1[n], hr = new Date((k.time + 3600) * 1000).getUTCHours(), hm = p.fx_hours || 'BEST';
    if (hm === 'BEST' && ![2, 3, 14, 15, 17, 21, 22, 23].includes(hr)) return null;
    if (hm === 'NO_BAD' && [0, 5, 6, 8, 16].includes(hr)) return null;
    const ctx = x.ctx || {}, m15 = (ctx.M15 && ctx.M15.length > 20 ? ctx.M15 : I.resample(m1, 15)).filter(z => z.time + 900 <= now + 60), m5 = (ctx.M5 && ctx.M5.length > 25 ? ctx.M5 : I.resample(m1, 5)).filter(z => z.time + 300 <= now + 60);
    const NB = Math.max(4, Math.round((Number(p.fx_rng) || 4) * 4)); if (m15.length < NB || m5.length < 22) return null;
    let hi = -Infinity, lo = Infinity; for (const z of m15.slice(-NB)) { hi = Math.max(hi, z.high); lo = Math.min(lo, z.low); }
    const rng = hi - lo; if (!(rng > 0)) return null; const pos = (k.close - lo) / rng, Z = Number(p.fx_zone) || 0.15;
    const zone = pos >= 1 - Z ? 1 : pos <= Z ? -1 : 0; if (!zone) return null;
    const st = I.stoch(m5, 14, 3, 3), K = st.k[st.k.length - 1], LV = Number(p.fx_st) || 90; if (K == null || !(zone > 0 ? K >= LV : K <= 100 - LV)) return null;
    const col = z => (z.close > z.open ? 1 : z.close < z.open ? -1 : 0), d = -zone;
    let trig = '';
    if (col(k) === d && col(m1[n - 1]) === -d && col(m1[n - 2]) === -d) trig = L('разворотная свеча', 'Umkehrkerze', 'reversal candle');
    else { const a = I.atr(m1, 14)[n], pv = m1[n - 1]; if (a > 0 && n > 11) { let h10 = -Infinity, l10 = Infinity; for (let j = n - 10; j <= n; j++) { h10 = Math.max(h10, m1[j].high); l10 = Math.min(l10, m1[j].low); }
      if (d < 0 && col(pv) > 0 && col(k) < 0 && Math.abs(k.high - pv.high) <= 0.2 * a && Math.max(k.high, pv.high) >= h10) trig = L('пинцет', 'Pinzette', 'tweezers');
      if (d > 0 && col(pv) < 0 && col(k) > 0 && Math.abs(k.low - pv.low) <= 0.2 * a && Math.min(k.low, pv.low) <= l10) trig = L('пинцет', 'Pinzette', 'tweezers'); } }
    if (!trig) return null; if (d > 0 ? p.fx_buy === false : p.fx_sell === false) return null;
    const txt = L(`цена у ${zone > 0 ? 'верха' : 'низа'} диапазона M15 за ${NB / 4} ч (${Math.round(pos * 100)} %), стохастик M5 ${Math.round(K)}, ${trig.ru || trig} → ${d > 0 ? 'вверх' : 'вниз'} к середине`,
      `Preis am ${zone > 0 ? 'oberen' : 'unteren'} Rand der M15-Spanne, Stoch M5 ${Math.round(K)}`, `price at the ${zone > 0 ? 'top' : 'bottom'} of the M15 range, stoch M5 ${Math.round(K)}`);
    return Object.assign(sig(d, 85, txt), { noFlip: true, bar: k.time, expiry: Number(p.expiry) || 900 });
  },
  n_tweezer(x, p) {
    const tf = p.tw_tf || 'M1', pm = parseInt(tf.slice(1), 10) || 1, now = serverNow(), m1 = x.c; if (!m1 || m1.length < 40) return null;
    const early = Number(p.tw_early) || 0, all = pm === 1 ? m1.slice() : I.resample(m1, pm, true), last = all.length - 1, formingK = all[last].time + pm * 60 > now;
    let q, left = 0;
    if (formingK) { left = all[last].time + pm * 60 - now; if (early > 0 && left > 0 && left <= early) q = last; else q = last - 1; } else q = last;
    const c = all.slice(0, q + 1), a = I.atr(c, 14)[q], N = Math.max(3, Number(p.tw_ext) || 10); if (!(a > 0) || q < N + 2) return null;
    const pv = c[q - 1], k = c[q], col = z => (z.close > z.open ? 1 : z.close < z.open ? -1 : 0), tol = (Number(p.tw_tol) || 0.1) * a;
    let hiN = -Infinity, loN = Infinity; for (let j = q - N; j <= q; j++) { hiN = Math.max(hiN, c[j].high); loN = Math.min(loN, c[j].low); }
    let d = 0;
    if (Math.abs(k.high - pv.high) <= tol && col(pv) > 0 && col(k) < 0 && Math.max(k.high, pv.high) >= hiN) d = -1;
    else if (Math.abs(k.low - pv.low) <= tol && col(pv) < 0 && col(k) > 0 && Math.min(k.low, pv.low) <= loN) d = 1;
    if (!d || (d > 0 ? p.tw_buy === false : p.tw_sell === false)) return null;
    // 27.11.2026 (user): protection from the saw – before the tweezer at least tw_run candles of one colour in a row (candle 1 included).
    const RUN = Number(p.tw_run) || 0; if (RUN > 1) { let r = 0; for (let j = q - 1; j >= 0 && col(c[j]) === col(pv); j--) r++; if (r < RUN) return null; }
    let tr = '';
    if (p.tw_trend && p.tw_trend !== 'OFF') { const tm = parseInt(String(p.tw_trend).slice(1), 10) || 5, tc = I.resample(m1.filter(z => z.time + 60 <= now), tm);
      if (!tc || tc.length < 22) return null; const cl = tc.map(z => z.close), f = I.ema(cl, 9), sl = I.ema(cl, 21), n = cl.length - 1;
      const t = f[n] > sl[n] && cl[n] > sl[n] ? 1 : f[n] < sl[n] && cl[n] < sl[n] ? -1 : 0; if (t !== d) return null; tr = ' M' + tm; }
    const isEarly = q === last && formingK, TF = 'M' + pm;
    const txt = L(`${isEarly ? `⏰ за ${Math.round(left)} с до закрытия: ` : ''}пинцет ${d < 0 ? 'сверху (одинаковые максимумы)' : 'снизу (одинаковые минимумы)'} на ${TF}${tr ? ', по тренду' + tr : ''} → ${d > 0 ? 'вверх' : 'вниз'}`,
      `${isEarly ? `⏰ ${Math.round(left)} s vor Schluss: ` : ''}Pinzette ${d < 0 ? 'oben' : 'unten'} auf ${TF}${tr ? ', mit Trend' + tr : ''}`,
      `${isEarly ? `⏰ ${Math.round(left)} s before the close: ` : ''}tweezers ${d < 0 ? 'top' : 'bottom'} on ${TF}${tr ? ', with trend' + tr : ''}`);
    return Object.assign(sig(d, 85, txt), { noFlip: true, bar: c[q].time, expiry: Number(p.expiry) || 120, ...(isEarly ? { entry: c[q].time + pm * 60 } : {}) });
  },
  n_pin(x, p) {
    const tf = p.pn_tf || 'M1', pm = parseInt(tf.slice(1), 10) || 1, now = serverNow();
    const m1 = x.c; if (!m1 || m1.length < 40) return null;
    const early = p.pn_early_on === false ? 0 : Number(p.pn_early) || 0; // 28.11.2026 (user): early signal on/off
    // Candles of the TF incl. the forming one (live) when early is on; else only closed.
    const all = pm === 1 ? m1.slice() : I.resample(m1, pm, true);
    let last = all.length - 1; const formingK = all[last].time + pm * 60 > now;
    let q, left = 0;
    if (formingK) {
      left = all[last].time + pm * 60 - now;
      if (early > 0 && left > 0 && left <= early) q = last; else { q = last - 1; }
    } else q = last;
    // A closed candle is checked only right after it closed (one scan per candle in 'both' mode is handled by noFlip/bar).
    const c = all.slice(0, q + 1), a = I.atr(c, 14);
    const at = j => pinAt(c, a, j, p);
    const r = at(q); if (!r) return null;
    const d = -r.D; if (d > 0 ? p.pn_buy === false : p.pn_sell === false) return null;
    // 28.11.2026 (user): only with the trend – EMA pn_ema (50) on this TF: price above a rising EMA = only CALL (the small candle
    // ends a pullback down), below a falling EMA = only PUT; flat / against = no signal.
    let trTxt = ''; if (p.pn_ema_on) { const per = Math.max(5, Number(p.pn_ema) || 50), e = I.ema(c.map(z => z.close), per);
      if (e[q] == null || e[q - 3] == null) return null; const t = c[q].close > e[q] && e[q] > e[q - 3] ? 1 : c[q].close < e[q] && e[q] < e[q - 3] ? -1 : 0;
      if (t !== d) return null; trTxt = `, по тренду EMA ${per}`; }
    const back = Math.max(r.n, Math.ceil((Number(p.expiry) || 180) / 60 / pm));
    for (let j = Math.max(21, q - back); j < q; j++) if (pinAt(c, a, j, p)) return null;
    const isEarly = q === last && formingK, TF = 'M' + pm;
    const txt = L(`${isEarly ? `⏰ за ${Math.round(left)} с до закрытия: ` : ''}импульс ${r.n} свечей ${r.D > 0 ? 'вверх' : 'вниз'} на ${TF} (${r.big} больших от ${p.pn_big_atr} ATR), свеча-остановка: тело ${r.stopPct} % от средних, хвост ${r.tail} % → разворот`,
      `${isEarly ? `⏰ ${Math.round(left)} s vor Schluss: ` : ''}Impuls ${r.n} Kerzen ${r.D > 0 ? 'aufwärts' : 'abwärts'} auf ${TF} (${r.big} große ab ${p.pn_big_atr} ATR), Stoppkerze: Körper ${r.stopPct} % der großen, Docht ${r.tail} % → Umkehr`,
      `${isEarly ? `⏰ ${Math.round(left)} s before the close: ` : ''}impulse of ${r.n} candles ${r.D > 0 ? 'up' : 'down'} on ${TF} (${r.big} big from ${p.pn_big_atr} ATR), stop candle: body ${r.stopPct} % of the big ones, wick ${r.tail} % → reversal`);
    return Object.assign(sig(d, 75, trTxt ? { ...txt, ru: txt.ru + trTxt } : txt), { noFlip: true, bar: c[q].time, expiry: Number(p.expiry) || 180, ...(isEarly ? { entry: c[q].time + pm * 60 } : {}) });
  },
  // Signal 1 against the jump at the close of the first minute; signal 2 with the jump at the close of minute 1 + after.
  // Early: in the last sp_early seconds of that minute (Pocket Option time), entry at the minute's close.
  n_spike5(x, p) {
    // 20.11.2026 (user): also the 10- and 15-minute candles. Each timeframe has its own switch, jump size, expiries and
    // "signal 2 after … min". One signal per minute: M15 is checked first, then M10, then M5 (their starts coincide).
    if (x.tfMin !== 1) return null;
    const c = x.c, i = c.length - 1, now = serverNow(), fm = c[i].time + 60 > now, early = Number(p.sp_early) || 0;
    if (fm && !early) return null;
    let left = 0; if (fm) { left = c[i].time + 60 - now; if (left <= 0 || left > early) return null; }
    const TFS = [
      { P: 15, on: p.sp_m15 === true, X: p.sp_atr15, re: p.sp_rev_exp15, A: p.sp_after15, ce: p.sp_cont_exp15 },
      { P: 10, on: p.sp_m10 === true, X: p.sp_atr10, re: p.sp_rev_exp10, A: p.sp_after10, ce: p.sp_cont_exp10 },
      { P: 5, on: p.sp_m5 !== false, X: p.sp_atr, re: p.sp_rev_exp, A: p.sp_after, ce: p.sp_cont_exp },
    ];
    for (const t of TFS) {
      if (!t.on) continue;
      const P = t.P, X = Number(t.X) || 0.8, A = Math.max(1, Math.min(P - 1, Math.round(Number(t.A) || 2)));
      const pos = (c[i].time / 60) % P; // minute inside the P-minute candle: 0 = first
      const k = pos === 0 && p.sp_rev !== false ? 'rev' : pos === A && p.sp_cont !== false ? 'cont' : null;
      if (!k) continue;
      const q = i - pos; if (q < 20 * P / 5 + 20 || c[q].time !== c[i].time - pos * 60) continue; // the jump minute must be in the data
      const mt = I.resample(c.slice(0, q), P); if (mt.length < 16 || mt[mt.length - 1].time + P * 60 !== c[q].time) continue;
      const at = I.atr(mt, 14)[mt.length - 1]; if (!(at > 0)) continue;
      const mv = c[q].close - c[q].open, D = Math.sign(mv); if (!D || Math.abs(mv) < X * at) continue;
      const d = k === 'rev' ? -D : D; if (d > 0 ? p.sp_buy === false : p.sp_sell === false) continue;
      const r = (Math.abs(mv) / at).toFixed(1), et = fm ? `⏰ за ${Math.round(left)} с до закрытия: ` : '', up = D > 0, tf = 'M' + P;
      const txt = k === 'rev'
        ? L(`${et}скачок ${up ? 'вверх' : 'вниз'} ${r} ATR ${tf} в первую минуту свечи ${tf} → откат ${d > 0 ? 'вверх' : 'вниз'}`, `${et}Sprung ${up ? 'nach oben' : 'nach unten'} ${r} ATR ${tf} in der ersten Minute → Rücklauf`, `${et}jump ${up ? 'up' : 'down'} ${r} ATR ${tf} in the first minute → pullback`)
        : L(`${et}скачок ${up ? 'вверх' : 'вниз'} ${r} ATR ${tf}, откат ${A} мин прошёл → снова ${up ? 'вверх' : 'вниз'} по скачку`, `${et}Sprung ${r} ATR ${tf}, Rücklauf ${A} Min vorbei → wieder mit dem Sprung`, `${et}jump ${r} ATR ${tf}, ${A}-min pullback over → with the jump again`);
      const exp = Number(k === 'rev' ? t.re : t.ce) || 120;
      return Object.assign(sig(d, 75, txt, exp), { bar: c[q].time + (k === 'rev' ? 0 : 1), entry: c[i].time + 60, noFlip: true, noReason: true });
    }
    return null;
  },
  n_serrev(x, p) {
    const c = x.c, i = x.last, atr = x.atr[i]; if (!(atr > 0) || i < 25) return null;
    const body = k => Math.abs(k.close - k.open);
    // Flat filters (user 08.11.2026: signals in a flat are no reversals): ADX at least sr_adx; the last 10 candles average at
    // least sr_vol x the range of the last 100; the series has a candle with a body of at least sr_big x the average. 0 = off.
    const amin = Number(p.sr_adx) || 0, a = x.adx[i]; if (amin && (!a || a.adx < amin)) return null;
    const vmin = Number(p.sr_vol) || 0;
    if (vmin && i > 100) { const rg = (f, t) => { let s = 0; for (let j = f; j <= t; j++) s += c[j].high - c[j].low; return s / (t - f + 1); }; if (rg(i - 9, i) < vmin * rg(i - 99, i)) return null; }
    const bigOk = (seg, ab) => !(Number(p.sr_big) > 0) || seg.some(q => body(q) >= Number(p.sr_big) * ab);
    if (p.sr_early) { // user 08.11.2026: signal already at the close of the pause candle (doji), no reversal candle
      let ab = 0; for (let j = i - 20; j < i; j++) ab += body(c[j]); ab /= 20; if (!(ab > 0)) return null;
      if (body(c[i]) / ab >= (Number(p.sr_pause) || 0.3)) return null;
      const s = Math.sign(c[i - 1].close - c[i - 1].open); if (!s) return null;
      let k = 0; for (let j = i - 1; j > i - 14 && j >= 0; j--) { if (Math.sign(c[j].close - c[j].open) === s) k++; else break; }
      if (k < (Number(p.sr_min) || 3)) return null;
      const seg = c.slice(i - k, i + 1), ext = s < 0 ? Math.min(...seg.map(q => q.low)) : Math.max(...seg.map(q => q.high));
      const mv = Math.abs(c[i - k].open - ext) / atr; if (mv < (Number(p.sr_move) || 1.5)) return null;
      if (!bigOk(seg, ab)) return null;
      const d = -s;
      return Object.assign(sig(d, 75, L(`${k} свечей ${s < 0 ? 'вниз' : 'вверх'} (${mv.toFixed(1)} ATR), закрылась свеча-пауза`, `${k} Kerzen ${s < 0 ? 'nach unten' : 'nach oben'} (${mv.toFixed(1)} ATR), Pausenkerze geschlossen`, `${k} candles ${s < 0 ? 'down' : 'up'} (${mv.toFixed(1)} ATR), pause candle closed`)), { noFlip: true, m5: m5Mini(x) });
    }
    const r = c[i], pz = c[i - 1], d = Math.sign(r.close - r.open); if (!d) return null;
    let ab = 0; for (let j = i - 21; j < i - 1; j++) ab += body(c[j]); ab /= 20; if (!(ab > 0)) return null;
    let k = 0; for (let j = i - 2; j > i - 15 && j >= 0; j--) { if (Math.sign(c[j].close - c[j].open) === -d) k++; else break; }
    if (k < (Number(p.sr_min) || 3)) return null;
    const seg = c.slice(i - 1 - k, i), ext = d > 0 ? Math.min(...seg.map(q => q.low)) : Math.max(...seg.map(q => q.high));
    const mv = Math.abs(c[i - 1 - k].open - ext) / atr; if (mv < (Number(p.sr_move) || 1.5)) return null;
    if (!bigOk(seg, ab)) return null;
    const pr = body(pz) / ab; if (pr >= (Number(p.sr_pause) || 0.3)) return null;
    if (d > 0 ? r.close <= pz.high : r.close >= pz.low) return null;
    if (p.sr_ema_on !== false) { const e = x.ema(Number(p.sr_ema) || 9)[i]; if (e == null || (r.close - e) * d <= 0) return null; }
    return Object.assign(sig(d, 75, L(`${k} свечей ${d > 0 ? 'вниз' : 'вверх'} (${mv.toFixed(1)} ATR), пауза, разворотная свеча закрылась ${d > 0 ? 'выше' : 'ниже'}`, `${k} Kerzen ${d > 0 ? 'nach unten' : 'nach oben'} (${mv.toFixed(1)} ATR), Pause, Umkehrkerze schließt ${d > 0 ? 'darüber' : 'darunter'}`, `${k} candles ${d > 0 ? 'down' : 'up'} (${mv.toFixed(1)} ATR), pause, reversal candle closed ${d > 0 ? 'above' : 'below'}`)), { noFlip: true, m5: m5Mini(x) });
  },
  n_impulse(x, p) {
    if (p.im_no_otc && x.otc) return null;
    const c = x.c, i = x.last, k = c[i], tf = (x.tfMin || 1) * 60, age = Date.now() / 1000 - k.time;
    if (age < 0 || age > (Number(p.im_sec) || 30) || age >= tf) return null;
    const atr = x.atr[i - 1]; if (!(atr > 0)) return null; // ATR of the closed candles
    const mv = k.close - k.open, d = Math.sign(mv); if (!d || Math.abs(mv) < (Number(p.im_atr) || 1) * atr) return null;
    const ext = d > 0 ? k.high : k.low, run = Math.abs(ext - k.open), back = Math.abs(ext - k.close);
    if (run > 0 && back / run * 100 > (Number(p.im_back) || 25)) return null;
    const r = Math.abs(mv) / atr, fade = p.im_dir === 'AGAINST';
    const tail = fade ? L(', вход против рывка', ', Einstieg gegen den Schub', ', entry against the move') : L('', '', '');
    return Object.assign(sig(fade ? -d : d, 75, L(`⏰ вход сейчас — за ${Math.round(age)} с цена прошла ${r.toFixed(1)} ATR ${d > 0 ? 'вверх' : 'вниз'}${tail.ru}`, `⏰ Einstieg jetzt – in ${Math.round(age)} s ${r.toFixed(1)} ATR ${d > 0 ? 'nach oben' : 'nach unten'}${tail.de}`, `⏰ enter now – ${r.toFixed(1)} ATR ${d > 0 ? 'up' : 'down'} in ${Math.round(age)} s${tail.en}`)), { entry: Math.floor(Date.now() / 1000), bar: k.time, noFlip: true,
      im: { sec: Math.round(age), atr: +r.toFixed(2), back: run > 0 ? Math.round(back / run * 100) : 0, fade: fade ? 1 : 0 } }); // journal (engine._logImpulse)
  },
  n_bbrsi(x, p) {
    const i = x.last, close = x.close[i], b = I.bollinger(x.close, Number(p.bb_period) || 20, Number(p.bb_mult) || 3)[i], r = x.rsi(2)[i];
    const lim = Number(p.bb_rsi) || 2, amax = Number(p.bb_adx) || 0, a = x.adx[i];
    if (!b || r == null) return null;
    if (amax && (!a || a.adx >= amax)) return null;
    const ax = a ? `, ADX ${a.adx.toFixed(0)}` : '';
    if (close < b.lo && r < lim) return Object.assign(sig(1, 75, L(`закрытие ниже Bollinger, RSI 2 = ${r.toFixed(1)}${ax}`, `Schluss unter Bollinger, RSI 2 = ${r.toFixed(1)}${ax}`, `close below Bollinger, RSI 2 = ${r.toFixed(1)}${ax}`)), { noFlip: true });
    if (close > b.up && r > 100 - lim) return Object.assign(sig(-1, 75, L(`закрытие выше Bollinger, RSI 2 = ${r.toFixed(1)}${ax}`, `Schluss über Bollinger, RSI 2 = ${r.toFixed(1)}${ax}`, `close above Bollinger, RSI 2 = ${r.toFixed(1)}${ax}`)), { noFlip: true });
    return null;
  },
  n_stochenv(x, p) {
    const i = x.last, m = x.sma(p.env_period || 20), pct = (p.env_pct || 0.1) / 100, z = p.stoch_zone || 20;
    const { k } = x.stoch(p.stoch_k || 5, 3, 3); if (m[i - 1] === null) return null;
    const touchedLo = x.c.slice(i - 3, i + 1).some((c, j) => c.low < m[i - 3 + j] * (1 - pct));
    const touchedHi = x.c.slice(i - 3, i + 1).some((c, j) => c.high > m[i - 3 + j] * (1 + pct));
    if (touchedLo && k[i - 1] < z && k[i] >= z) return sig(1, 74, L('касание нижней Envelopes, Stochastic вышел из зоны 20', 'unteres Envelope berührt, Stochastic verlässt Zone 20', 'lower envelope touched, Stochastic leaves zone 20'));
    if (touchedHi && k[i - 1] > 100 - z && k[i] <= 100 - z) return sig(-1, 74, L('касание верхней Envelopes, Stochastic вышел из зоны 80', 'oberes Envelope berührt, Stochastic verlässt Zone 80', 'upper envelope touched, Stochastic leaves zone 80'));
    return null;
  },
  // Trend pullback: only with the trend, after the pullback ended. Up (down = mirror): the last two confirmed swing highs
  // and lows rise and the last low is before the last high; the pullback from that high lasts at most tp_bars_max candles,
  // is tp_depth_min–tp_depth_max % of the impulse and keeps above the last low; entry = a candle with the trend closing
  // beyond the previous candle's high but not beyond the last high, on the right side of the EMA.
  n_trendpull(x, p) {
    const c = x.c, i = x.last, R = Math.max(1, Number(p.tp_right) || 2), atr = x.atr[i], ema = x.ema(Number(p.tp_ema) || 20)[i];
    if (!atr || ema == null) return null;
    // Swing points confirmed by R candles on each side, newest first. dir 1 = highs, -1 = lows (value × dir compares both alike).
    const swings = d => {
      const v = k => (d > 0 ? c[k].high : -c[k].low), out = [];
      for (let j = i - R; j >= Math.max(R, i - 80) && out.length < 2; j--) {
        let ok = true;
        for (let q = j - R; q <= j + R && ok; q++) if (q !== j && (q < j ? v(q) >= v(j) : v(q) > v(j))) ok = false;
        if (ok) out.push(j);
      }
      return out;
    };
    const H = swings(1), Lo = swings(-1); if (H.length < 2 || Lo.length < 2) return null;
    const dp = v => v.toFixed(v > 20 ? 3 : 5);
    for (const d of [1, -1]) {
      if (d > 0 ? p.tp_buy === false : p.tp_sell === false) continue;
      // Up: peak = last high, base = last low. Down: peak = last low, base = last high.
      const peaks = d > 0 ? H : Lo, bases = d > 0 ? Lo : H;
      const val = k => (d > 0 ? c[k].high : c[k].low), baseVal = k => (d > 0 ? c[k].low : c[k].high);
      if ((val(peaks[0]) - val(peaks[1])) * d <= 0 || (baseVal(bases[0]) - baseVal(bases[1])) * d <= 0) continue;
      if (bases[0] >= peaks[0]) continue;
      const bars = i - peaks[0]; if (bars > (Number(p.tp_bars_max) || 5)) continue;
      const peak = val(peaks[0]), base = baseVal(bases[0]), imp = (peak - base) * d;
      if (imp < (Number(p.tp_imp_atr) || 0) * atr) continue;
      let far = baseVal(peaks[0] + 1); // the far end of the pullback ("bottom" when going up)
      let farI = peaks[0] + 1;
      for (let k = peaks[0] + 1; k <= i; k++) { const v = baseVal(k); if ((far - v) * d >= 0 && (k === peaks[0] + 1 || (far - v) * d > 0)) { far = v; farI = k; } }
      const depth = (peak - far) * d / imp * 100;
      if (depth < Number(p.tp_depth_min) || depth > Number(p.tp_depth_max) || (far - base) * d <= 0) continue;
      const k = c[i], cl = k.close;
      if ((cl - k.open) * d <= 0 || (cl - (d > 0 ? c[i - 1].high : c[i - 1].low)) * d <= 0 || (cl - peak) * d > 0 || (cl - ema) * d <= 0) continue;
      // Not late (user, 06.11.2026): only the first candle closing with the trend from the pullback's far end, and at most
      // tp_return_max % of the pullback already won back when entering.
      if (p.tp_first !== false) { let turned = false; for (let q = farI; q < i; q++) if (I.dirOf(c[q]) === d) turned = true; if (turned) continue; }
      if (Number(p.tp_return_max) > 0 && (cl - far) * d > Number(p.tp_return_max) / 100 * (peak - far) * d) continue;
      if ((peak - cl) * d < (Number(p.tp_room_atr) || 0) * atr) continue;
      if ((cl - far) * d > (Number(p.tp_candle_atr) || Infinity) * atr) continue;
      const pct = depth.toFixed(0), stop = dp(far);
      return sig(d, 75, L(`откат ${pct} % закончился, вход по тренду; отмена ${stop}`, `Rücklauf ${pct} % beendet, Einstieg im Trend; Abbruch ${stop}`, `${pct} % pullback over, entry with the trend; cancel at ${stop}`));
    }
    return null;
  },
};

// Shared filters from the strategy settings.
function passesFilters(x, p, s, type) {
  const a = x.adx[x.last];
  if (p.min_adx && (!a || a.adx < p.min_adx)) return false;
  if (p.max_adx && a && a.adx > p.max_adx) return false;
  if (p.flat_pips) {
    const pip = x.close[x.last] > 20 ? 0.01 : 0.0001, seg = x.c.slice(-10);
    if ((Math.max(...seg.map(k => k.high)) - Math.min(...seg.map(k => k.low))) / pip < p.flat_pips) return false;
  }
  if (p.no_countertrend && type === 'trend' && a && a.adx >= 25 && s.dir !== (a.pdi > a.mdi ? 1 : -1)) return false;
  // Trend strategies: no CALL straight into resistance, no PUT straight into support (room in average candles).
  // Reversal strategies need no such filter – they trade against the move anyway.
  if (type === 'trend' && p.room_check) {
    const r = roomAhead(x.c, x.last, s.dir);
    if (r.dist < (Number(p.room_min) || 1)) return false;
  }
  return true;
}

// Market rules for the reversal setups (user, 28.10.2026: "only on a volatile market; never CALL into resistance,
// never PUT into support"). mk_vol: the last 10 candles average at least mk_vol × the average of the last 60;
// mk_big: one of the last 10 candles is at least mk_big × that average; mk_room: room to the next level in the trade's
// direction in average candles (no CALL right under resistance, no PUT right above support). 0 = off.
function marketOk(x, p, dir) {
  const c = x.c, i = x.last;
  if (p.mk_vol || p.mk_big) {
    if (i < 60) return false;
    const rg = j => c[j].high - c[j].low;
    let a60 = 0, a10 = 0, big = 0;
    for (let j = i - 59; j <= i; j++) a60 += rg(j); a60 /= 60;
    for (let j = i - 9; j <= i; j++) { a10 += rg(j); big = Math.max(big, rg(j)); } a10 /= 10;
    if (p.mk_vol && a10 < p.mk_vol * a60) return false;
    if (p.mk_big && big < p.mk_big * a60) return false;
  }
  if (p.mk_room && roomAhead(c, i, dir).dist < p.mk_room) return false;
  return true;
}

// The strategy's own values: defaults overridden by the user's values – only for keys the strategy uses.
function paramsFor(name, settings) {
  const user = settings.strategy_settings?.[name] || {};
  const p = { ...DEFAULTS[name] };
  for (const k of Object.keys(p)) if (user[k] !== null && user[k] !== undefined) p[k] = user[k];
  return p;
}

// Appended to the reason so the card says what the signal expects.
const EXPECT = {
  reversal: L(' → ожидается разворот', ' → Rücksprung erwartet', ' → rebound expected'),
  follow: L(' → движение продолжится', ' → Bewegung geht weiter', ' → move continues'),
};
const addText = (reason, extra) => (reason && typeof reason === 'object'
  ? { ru: (reason.ru || '') + extra.ru, de: (reason.de || '') + extra.de, en: (reason.en || '') + extra.en }
  : String(reason || '') + extra.de);

// "Why (last hour)" (11.11.2026): per strategy how many signals were found and where the filters dropped them.
const WHY = {}, WHY_SEEN = new Map();
function whyAdd(name, key, field) {
  if (key) { const k = name + '|' + key + '|' + field; if (WHY_SEEN.has(k)) return; WHY_SEEN.set(k, Date.now()); if (WHY_SEEN.size > 5000) { const lim = Date.now() - 3600e3; for (const [a, b] of WHY_SEEN) if (b < lim) WHY_SEEN.delete(a); } }
  const m = Math.floor(Date.now() / 60000), list = (WHY[name] = WHY[name] || []);
  let b = list[list.length - 1]; if (!b || b.m !== m) { b = { m, n: {} }; list.push(b); while (list.length && list[0].m < m - 60) list.shift(); }
  b.n[field] = (b.n[field] || 0) + 1;
}
function whyHour() {
  const m = Math.floor(Date.now() / 60000), out = {};
  for (const [name, list] of Object.entries(WHY)) { const s = {}; for (const b of list) if (b.m >= m - 60) for (const [k, v] of Object.entries(b.n)) s[k] = (s[k] || 0) + v; out[name] = s; }
  return out;
}

// candlesByTf: { M1: [...], M2: [...] }; tfs: per-strategy timeframe lists.
function evaluate(candlesByTf, enabled, settings) {
  const out = [], ctxs = {};
  for (const name of enabled) {
    if (name === 'n_zone') { // own logic on M1…M5 + M5/M15 zones, no general filters
      const base = candlesByTf.M1; if (!base) continue;
      for (const tf of settings.strat_tfs?.n_zone?.length ? settings.strat_tfs.n_zone : ['M1']) {
        let c = candlesByTf[tf]; if (!c || tf[0] !== 'M') continue;
        const sec = Number(tf.slice(1)) * 60, own = candlesByTf.ctx?.M5;
        if (sec === 300 && own) c = own.filter(k => k.time < c[0].time).concat(c); // M5: longer history
        const z = zoneSignal(c, base, candlesByTf.ctx?.M5, candlesByTf.ctx?.M15, sec);
        if (z) out.push({ dir: z.dir, strength: 80, reason: `Зона ${z.levelTf} ${+z.level.toPrecision(6)} · RSI ${Math.round(z.rsi)}`, strategy: name, tf, expiry: Number(paramsFor(name, settings).expiry) || 180 });
      }
      continue;
    }
    const fn = S[name]; if (!fn) continue;
    const base = paramsFor(name, settings);
    // Several presets can be on at once (settings.strat_presets[name] = indexes): a signal when any of them fires,
    // the first one wins. None chosen = the strategy's own settings.
    const chosen = (settings.strat_presets?.[name] || []).map(n => PRESETS[name]?.[n]).filter(Boolean);
    const sets = chosen.length ? chosen.map(pr => ({ p: { ...base, ...pr.values }, pr })) : [{ p: base, pr: null }];
    // 26.11.2026: n_macross builds M2/M5/M15 itself from M1 – fed M2 candles it made fake 4-minute candles (wrong crosses).
    for (const tf of (name === 'n_macross' || name === 'n_stochx' || name === 'n_alligator' || name === 'n_fxedge' || name === 'n_katy' || name === 'n_algflat' || name === 'n_scrma') ? ['M1'] : (settings.strat_tfs?.[name] || ['M1'])) {
      const c = candlesByTf[tf]; if (!c || c.length < 60) continue;
      const x = (ctxs[tf] ??= ctx(c)); if (name === 'n_macross' || name === 'n_stochx' || name === 'n_alligator' || name === 'n_fxedge' || name === 'n_katy' || name === 'n_algflat' || name === 'n_scrma') x.userTf = (settings.strat_tfs?.[name] || [])[0]; // the TF chosen for the strategy = its search TF
      x.tfMin = (parseInt(tf.slice(1), 10) || 1) / (tf[0] === 'S' ? 60 : 1); // S15 = 0.25 min, not 15 (19.11.2026: gave 45-min expiries). 27.11.2026: was commented out by mistake in 1.0.243 – n_levelstoch / n_lsweather gave nothing
      x.ctx = candlesByTf.ctx; x.otc = !!candlesByTf.otc; x.asset = candlesByTf.asset; // higher timeframes from their own history (M5/M15), for multi-timeframe strategies
      // Lab strategies have their own three stages, risk checks run in the engine; no general filters here.
      if (LAB.STRAT[name]) {
        let r = null; try { r = fn(x, base); } catch { r = null; }
        if (!r) continue;
        const wk = `${candlesByTf.asset || '?'}|${tf}|${c[c.length - 1].time}|${r.bar || ''}|${r.dir}`;
        whyAdd(name, wk, 'found'); whyAdd(name, wk, 'passed');
        out.push({ ...r, strategy: name, tf, mode: 'lab', expiry: Number(r.expiry), strength: clamp(r.strength), whyKey: wk });
        continue;
      }
      let s = null, p = base, pr = null, wkey = '', wfound = false, wlast = '';
      for (const set of sets) {
        x.logOn = set === sets[0]; // with several profiles the log follows the first one
        let r; try { r = fn(x, set.p); } catch { r = null; }
        if (r && r.dir) {
          wkey = `${candlesByTf.asset || '?'}|${tf}|${c[c.length - 1].time}|${r.bar || ''}|${r.dir}`;
          if (set === sets[0] || !wfound) { whyAdd(name, wkey, 'found'); wfound = true; }
          if (name === 'n_spike5' || name === 'n_tweezer' || name === 'n_macross' || name === 'n_stochx' || name === 'n_alligator' || name === 'n_fxedge' || name === 'n_katy' || name === 'n_algflat' || name === 'n_scrma' || passesFilters(x, set.p, r, META[name][1]) && marketOk(x, set.p, set.p.follow_move && !r.noFlip ? -r.dir : r.dir)) { s = r; p = set.p; pr = set.pr; break; }
          wlast = 'filters';
        }
      }
      if (!s) { if (wlast) whyAdd(name, wkey, wlast); continue; }
      // Market regime (I.regime): shown on the card; with regime_filter trend strategies only in TREND,
      // reversal strategies only in RANGE, nothing in CHAOS.
      if (x.rg === undefined) x.rg = I.regime(c, c.length - 1, settings);
      // Backtest 04.11.2026 (17 OTC pairs, 5 days M1): CHAOS 36 % (n 70, CI up to 47 %) → skipped by default (chaos_skip);
      // the type mapping gave no gain (trend strategies not better in TREND, reversal ones not better in RANGE) → opt-in.
      if (name !== 'n_spike5' && name !== 'n_tweezer' && name !== 'n_macross' && name !== 'n_stochx' && name !== 'n_alligator' && name !== 'n_fxedge' && name !== 'n_katy' && name !== 'n_algflat' && name !== 'n_scrma' && x.rg && x.rg.regime === 'CHAOS' && settings.chaos_skip !== false) { whyAdd(name, wkey, 'chaos'); continue; }
      // General market strictness for all strategies and pairs (mkt_level 0–3, user 08.11.2026): weak markets are skipped.
      // ATR now / the pair's average ATR in the window, ADX, and a big candle among the last 10 (× average range).
      const ML = MKT_LEVELS[Number(settings.mkt_level) || 0];
      if (ML && name !== 'n_spike5' && name !== 'n_tweezer' && name !== 'n_macross' && name !== 'n_stochx' && name !== 'n_alligator' && name !== 'n_fxedge' && name !== 'n_katy' && name !== 'n_algflat' && name !== 'n_scrma') {
        if (x.mkt === undefined) {
          const n = c.length - 1, a = x.atr, ad = x.adx[n];
          let sum = 0, cnt = 0; for (let j = 14; j < n; j++) if (a[j] > 0) { sum += a[j]; cnt++; }
          let rg = 0, big = 0; for (let j = n - 99 < 0 ? 0 : n - 99; j <= n; j++) rg += c[j].high - c[j].low; rg /= Math.min(100, n + 1);
          for (let j = n - 9; j <= n; j++) big = Math.max(big, c[j].high - c[j].low);
          x.mkt = { atr: cnt && a[n] > 0 ? a[n] / (sum / cnt) : 0, adx: ad ? ad.adx : 0, big: rg > 0 ? big / rg : 0 };
        }
        const m = x.mkt; if (m.atr < ML.atr || m.adx < ML.adx || m.big < ML.big) { whyAdd(name, wkey, 'mkt'); continue; }
      }
      // Small candles (rg_vol, 0 = off): average size of the last 5 candles / average of the pair's other candles on this timeframe.
      const minVol = Number(settings.rg_vol ?? 0.7);
      if (minVol > 0 && name !== 'n_spike5' && name !== 'n_tweezer' && name !== 'n_macross' && name !== 'n_stochx' && name !== 'n_alligator' && name !== 'n_fxedge' && name !== 'n_katy' && name !== 'n_algflat' && name !== 'n_scrma') {
        if (x.volRatio === undefined) {
          const sz = k => k.high - k.low, n5 = c.length - 5;
          const a5 = c.slice(n5).reduce((t, k) => t + sz(k), 0) / 5, rest = c.slice(0, n5).reduce((t, k) => t + sz(k), 0) / n5;
          x.volRatio = rest > 0 ? a5 / rest : null;
        }
        if (x.volRatio !== null && x.volRatio < minVol) { whyAdd(name, wkey, 'small'); continue; }
      }
      // regime_mode: off | auto (by strategy type) | trend (only in TREND) | range (only in RANGE, ADX below rg_range_adx).
      const rm = settings.regime_mode || (settings.regime_filter ? 'auto' : 'off');
      if (x.rg && rm !== 'off' && name !== 'n_sharp' && name !== 'n_levelstoch' && name !== 'n_lsweather' && name !== 'n_spike5' && name !== 'n_tweezer' && name !== 'n_macross' && name !== 'n_stochx' && name !== 'n_alligator' && name !== 'n_fxedge' && name !== 'n_katy' && name !== 'n_algflat' && name !== 'n_scrma') {
        const want = rm === 'auto' ? (META[name][1] === 'trend' ? 'TREND' : 'RANGE') : rm.toUpperCase();
        if (x.rg.regime !== want) { whyAdd(name, wkey, 'regime'); continue; }
        if (want === 'RANGE' && x.rg.adx >= (Number(settings.rg_range_adx) || 25)) { whyAdd(name, wkey, 'regime'); continue; }
      }
      if (x.rg) s.regime = x.rg.regime;
      if (pr && chosen.length > 1) { s.reason = addText(s.reason, L(` · ${pr.name.ru}`, ` · ${pr.name.de}`, ` · ${pr.name.en}`)); if (!s.model) s.model = pr.name.ru; }
      // Reversal strategies bet against the last move; with follow_move they trade with it instead.
      let mode = 'trend';
      // The Stochastic trigger of n_sharp already gives the direction of the turn: "follow the move" must not flip it
      // (user, 04.11.2026: Stochastic turned up from 20, the card said PUT).
      if (META[name][1] === 'rev' && s.noFlip) { mode = s.follow ? 'follow' : 'reversal'; if (!s.noReason) s.reason = addText(s.reason, EXPECT[mode]); }
      else if (META[name][1] === 'rev') {
        mode = p.follow_move ? 'follow' : 'reversal';
        if (p.follow_move) s.dir = -s.dir;
        s.reason = addText(s.reason, EXPECT[mode]);
      }
      const n = parseInt(tf.slice(1), 10) || 1, tfSec = tf[0] === 'S' ? n : n * 60; // S10 = 10 s, M5 = 300 s
      let expiry = s.expiry || p.expiry; if (!expiry || expiry === 'auto') expiry = tfSec;
      whyAdd(name, wkey, 'passed');
      out.push({ ...s, strategy: name, tf: s.tfLabel || tf, mode, expiry: Number(expiry), strength: clamp(s.strength), whyKey: wkey });
    }
  }
  return out;
}

const HELP = {
  n_impulse: [{
    title: L('Инструкция', 'Anleitung', 'Guide'),
    body: [
      L('Ловит резкое движение в начале свечи и даёт вход сразу, по направлению движения. Таймфрейм M1, интервал сканирования 5–10 с. Экспирация по умолчанию 1 мин.', 'Fängt eine scharfe Bewegung am Anfang der Kerze und gibt den Einstieg sofort, in Bewegungsrichtung. Zeitrahmen M1, Scan-Intervall 5–10 s. Ablauf standardmäßig 1 Min.', 'Catches a sharp move at the start of the candle and gives the entry at once, in the move direction. Timeframe M1, scan interval 5–10 s. Default expiry 1 min.'),
      L('Не проверена на истории: в минутных свечах не видно, что было в первые секунды, а приложение не хранит тики. На истории вход после закрытия резкой свечи по её направлению давал 49–50 %. Только демо, смотрите результат в Истории → Статистика.', 'Nicht auf der Historie geprüft: Minutenkerzen zeigen nicht die ersten Sekunden, und die App speichert keine Ticks. Auf der Historie brachte ein Einstieg nach Schluss einer scharfen Kerze in ihre Richtung 49–50 %. Nur Demo, Ergebnis unter Verlauf → Statistik.', 'Not tested on history: minute candles do not show the first seconds and the app stores no ticks. On history, entering after a sharp candle closed, in its direction, gave 49–50 %. Demo only; see History → Statistics.'),
      L('«Против рывка»: та же проверка, но вход в обратную сторону — на откат после рывка. Проверка-приближение (свеча M3 как M1, 12 обычных пар): по рывку 43–46 %, против рывка от 1,5 ATR на 2 мин 56–57 %. Уровень «Против рывка, 2 мин» уже настроен так.', '„Gegen den Schub“: dieselbe Prüfung, Einstieg aber in die Gegenrichtung – auf den Rücksetzer. Näherungstest (M3-Kerze als M1, 12 normale Paare): mit dem Schub 43–46 %, dagegen ab 1,5 ATR bei 2 Min 56–57 %. Stufe „Gegen den Schub, 2 Min“ ist so eingestellt.', '"Against the move": the same check, entry the other way – on the pullback. Approximate test (M3 candle as M1, 12 regular pairs): with the move 43–46 %, against it from 1.5 ATR at 2 min 56–57 %. The level "Against the move, 2 min" is set up that way.'),
    ],
  }],
  n_bbrsi: [{
    title: L('Инструкция и проверка на истории', 'Anleitung und Prüfung auf der Historie', 'Guide and history test'),
    body: [
      L('Возврат к средней: цена резко ушла за полосу Bollinger, RSI 2 в крайней зоне, рынок во флэте — ждём короткий откат назад. Сигнал на закрытой свече, входить сразу на следующей. Таймфрейм M1. Фильтр тренда к этой стратегии не применяется.', 'Rückkehr zur Mitte: Preis schießt über das Bollinger-Band, RSI 2 im Extrem, Markt seitwärts – erwartet wird ein kurzer Rücklauf. Signal auf der geschlossenen Kerze, sofort in der nächsten einsteigen. Zeitrahmen M1. Der Trendfilter gilt hier nicht.', 'Mean reversion: price shoots beyond the Bollinger band, RSI 2 at an extreme, market flat – a short move back is expected. Signal on the closed candle, enter right in the next one. Timeframe M1. The trend filter does not apply here.'),
      L('Проверка на 12 обычных парах, 4 месяца M1 (11.06–07.10.2026), вход на открытии следующей свечи. «Строго» (BB 3, RSI 2 < 2, ADX < 25): 2921 сигнал, 5 мин 55,7 % (первая половина 56,4 %, вторая 55,0 %). «Чаще» (BB 2,5, RSI 2 < 5, ADX < 20): 13133 сигнала, 3 мин 53,5 %, 5 мин 53,6 %, ровно в обеих половинах. Окупаемость около 54 %. Задержка входа и OTC не проверены — сначала демо.', 'Test auf 12 normalen Paaren, 4 Monate M1 (11.06.–07.10.2026), Einstieg zur Eröffnung der nächsten Kerze. „Streng“ (BB 3, RSI 2 < 2, ADX < 25): 2921 Signale, 5 Min 55,7 % (erste Hälfte 56,4 %, zweite 55,0 %). „Öfter“ (BB 2,5, RSI 2 < 5, ADX < 20): 13133 Signale, 3 Min 53,5 %, 5 Min 53,6 %, gleichmäßig in beiden Hälften. Break-even etwa 54 %. Einstiegsverzögerung und OTC nicht geprüft – zuerst Demo.', 'Test on 12 regular pairs, 4 months of M1 (11.06–07.10.2026), entry at the next candle open. "Strict" (BB 3, RSI 2 < 2, ADX < 25): 2921 signals, 5 min 55.7 % (first half 56.4 %, second 55.0 %). "More often" (BB 2.5, RSI 2 < 5, ADX < 20): 13133 signals, 3 min 53.5 %, 5 min 53.6 %, even in both halves. Break-even about 54 %. Entry delay and OTC untested – demo first.'),
    ],
  }],
  n_levelstoch: [{
    title: L('Инструкция и проверка на истории', 'Anleitung und Prüfung auf der Historie', 'Guide and history test'),
    body: [
      L('Уровень: минимум 2 касания на M15. Вход: пин-бар на закрытой свече M5 у уровня, подход без большой свечи, Stochastic 3 1 1 в зоне 20/80 и разворачивается. У Stochastic 3 1 1 одна линия, поэтому пересечения линий нет. Таймфрейм стратегии оставьте M1: она сама считает M5.', 'Level: mindestens 2 Berührungen auf M15. Einstieg: Pinbar auf geschlossener M5-Kerze am Level, Anlauf ohne große Kerze, Stochastic 3 1 1 in Zone 20/80 und drehend. Stochastic 3 1 1 hat nur eine Linie, daher keine Kreuzung. Zeitrahmen M1 lassen: M5 wird selbst berechnet.', 'Level: at least 2 touches on M15. Entry: pin bar on a closed M5 candle at the level, approach without a big candle, Stochastic 3 1 1 in zone 20/80 and turning. Stochastic 3 1 1 has one line, so no line cross. Keep timeframe M1: M5 is computed itself.'),
      L('Проверка на 12 обычных парах (около 8000 минут на пару): 82 сигнала, за 5 минут 43,6 % (±11). Сигналов мало, но заявленные 65 % не подтвердились, для окупаемости нужно около 54 %. OTC не проверялся и по умолчанию пропускается. Часы торговли указаны в UTC.', 'Test auf 12 normalen Paaren (etwa 8000 Minuten je Paar): 82 Signale, 5 Minuten 43,6 % (±11). Wenige Signale, aber die behaupteten 65 % wurden nicht bestätigt, Break-even etwa 54 %. OTC nicht geprüft und standardmäßig ausgelassen. Handelszeiten in UTC.', 'Test on 12 regular pairs (about 8000 minutes each): 82 signals, 5 minutes 43.6 % (±11). Few signals, but the claimed 65 % was not confirmed; break-even is about 54 %. OTC not tested and skipped by default. Trading hours are UTC.'),
    ],
  }],
  n_stochenv: [{
    title: L('Инструкция: уровни строгости', 'Anleitung: Strenge-Stufen', 'Guide: strictness levels'),
    body: [
      L('Строже: цена дальше за Envelopes и уже зона стохастика.', 'Strenger: Preis weiter jenseits der Envelopes, engere Stochastik-Zone.', 'Stricter: price further beyond the envelopes, narrower Stochastic zone.'),
      L('Как включить: нажмите один профиль вверху. Пока профиль включён, его значения заменяют такие же настройки ниже на странице; экспирация и таймфрейм остаются вашими. Без профиля работают ваши настройки. Несколько профилей дают сигнал, если сработал любой; для наблюдения лучше один.', 'Einschalten: oben ein Profil antippen. Solange es an ist, ersetzen seine Werte dieselben Einstellungen weiter unten; Ablaufzeit und Zeitrahmen bleiben Ihre. Ohne Profil gelten Ihre Einstellungen. Mehrere Profile geben ein Signal, wenn eines auslöst; zum Beobachten besser nur eines.', 'To switch on: tap one profile above. While it is on, its values replace the same settings further down; expiry and timeframe stay yours. Without a profile your settings apply. Several profiles signal when any fires; for observing use one.'),
      L('1 Очень часто: Envelopes 0,05 %, зона 30.', '1 Sehr oft: Envelopes 0,05 %, Zone 30.', '1 Very often: Envelopes 0.05 %, zone 30.'),
      L('2 Часто: Envelopes 0,07 %, зона 25.', '2 Oft: Envelopes 0,07 %, Zone 25.', '2 Often: Envelopes 0.07 %, zone 25.'),
      L('3 Средне: Envelopes 0,1 %, зона 20, обычная настройка.', '3 Mittel: Envelopes 0,1 %, Zone 20, Standard.', '3 Medium: Envelopes 0.1 %, zone 20, default.'),
      L('4 Строже: Envelopes 0,15 %, зона 20.', '4 Strenger: Envelopes 0,15 %, Zone 20.', '4 Stricter: Envelopes 0.15 %, zone 20.'),
      L('5 Строго: Envelopes 0,2 %, зона 15.', '5 Streng: Envelopes 0,2 %, Zone 15.', '5 Strict: Envelopes 0.2 %, zone 15.'),
      L('Строже — не значит прибыльнее: см. таблицу проверки. Проверяйте только на демо.', 'Strenger heißt nicht profitabler: siehe Prüftabelle. Nur auf Demo testen.', 'Stricter does not mean more profitable: see the test table. Test on demo only.'),
    ],
  }],
  n_ma25: [{
    title: L('Инструкция: уровни строгости', 'Anleitung: Strenge-Stufen', 'Guide: strictness levels'),
    body: [
      L('Строже: дольше не было пересечения линий перед сигналом. Прежние профили 1–3 теперь 2–4.', 'Strenger: längere Zeit ohne Kreuzung vor dem Signal. Die früheren Profile 1–3 sind jetzt 2–4.', 'Stricter: longer time without a cross before the signal. The former profiles 1–3 are now 2–4.'),
      L('Как включить: нажмите один профиль вверху. Пока профиль включён, его значения заменяют такие же настройки ниже на странице; экспирация и таймфрейм остаются вашими. Без профиля работают ваши настройки. Несколько профилей дают сигнал, если сработал любой; для наблюдения лучше один.', 'Einschalten: oben ein Profil antippen. Solange es an ist, ersetzen seine Werte dieselben Einstellungen weiter unten; Ablaufzeit und Zeitrahmen bleiben Ihre. Ohne Profil gelten Ihre Einstellungen. Mehrere Profile geben ein Signal, wenn eines auslöst; zum Beobachten besser nur eines.', 'To switch on: tap one profile above. While it is on, its values replace the same settings further down; expiry and timeframe stay yours. Without a profile your settings apply. Several profiles signal when any fires; for observing use one.'),
      L('1 Очень часто: Спокойно 5 свечей.', '1 Sehr oft: Ruhe 5 Kerzen.', '1 Very often: Calm 5 candles.'),
      L('2 Часто: Спокойно 8 свечей.', '2 Oft: Ruhe 8 Kerzen.', '2 Often: Calm 8 candles.'),
      L('3 Средне: Спокойно 10 свечей.', '3 Mittel: Ruhe 10 Kerzen.', '3 Medium: Calm 10 candles.'),
      L('4 Строже: Спокойно 12 свечей.', '4 Strenger: Ruhe 12 Kerzen.', '4 Stricter: Calm 12 candles.'),
      L('5 Строго: Спокойно 15 свечей.', '5 Streng: Ruhe 15 Kerzen.', '5 Strict: Calm 15 candles.'),
      L('Строже — не значит прибыльнее: см. таблицу проверки. Проверяйте только на демо.', 'Strenger heißt nicht profitabler: siehe Prüftabelle. Nur auf Demo testen.', 'Stricter does not mean more profitable: see the test table. Test on demo only.'),
    ],
  }],
  n_deeprev: [{
    title: L('Инструкция: уровни строгости', 'Anleitung: Strenge-Stufen', 'Guide: strictness levels'),
    body: [
      L('Строже: выше минимальная уверенность и больше обязательных условий. Направления остаются вашими.', 'Strenger: höhere Mindest-Zuversicht und mehr Pflichtbedingungen. Die Richtungen bleiben Ihre.', 'Stricter: higher minimum confidence and more required conditions. Directions stay yours.'),
      L('Как включить: нажмите один профиль вверху. Пока профиль включён, его значения заменяют такие же настройки ниже на странице; экспирация и таймфрейм остаются вашими. Без профиля работают ваши настройки. Несколько профилей дают сигнал, если сработал любой; для наблюдения лучше один.', 'Einschalten: oben ein Profil antippen. Solange es an ist, ersetzen seine Werte dieselben Einstellungen weiter unten; Ablaufzeit und Zeitrahmen bleiben Ihre. Ohne Profil gelten Ihre Einstellungen. Mehrere Profile geben ein Signal, wenn eines auslöst; zum Beobachten besser nur eines.', 'To switch on: tap one profile above. While it is on, its values replace the same settings further down; expiry and timeframe stay yours. Without a profile your settings apply. Several profiles signal when any fires; for observing use one.'),
      L('1 Очень часто: Уверенность от 5, без возврата RSI и без входа на M1.', '1 Sehr oft: Zuversicht ab 5, ohne RSI-Rückkehr und M1-Einstieg.', '1 Very often: Confidence from 5, no RSI return, no M1 entry.'),
      L('2 Часто: Уверенность от 5, без возврата RSI.', '2 Oft: Zuversicht ab 5, ohne RSI-Rückkehr.', '2 Often: Confidence from 5, no RSI return.'),
      L('3 Средне: Уверенность от 6, все правила, обычная настройка.', '3 Mittel: Zuversicht ab 6, alle Regeln, Standard.', '3 Medium: Confidence from 6, all rules, default.'),
      L('4 Строже: Уверенность от 7.', '4 Strenger: Zuversicht ab 7.', '4 Stricter: Confidence from 7.'),
      L('5 Строго: Уверенность от 8, уровень от 3 касаний.', '5 Streng: Zuversicht ab 8, Level ab 3 Berührungen.', '5 Strict: Confidence from 8, level from 3 touches.'),
      L('Строже — не значит прибыльнее: см. таблицу проверки. Проверяйте только на демо.', 'Strenger heißt nicht profitabler: siehe Prüftabelle. Nur auf Demo testen.', 'Stricter does not mean more profitable: see the test table. Test on demo only.'),
    ],
  }],
  n_strongtrend: [{
    title: L('Инструкция: уровни строгости', 'Anleitung: Strenge-Stufen', 'Guide: strictness levels'),
    body: [
      L('Профили 1–4 — прежние проверенные сочетания, они работают против импульса. Профили 5–9 — уровни строгости: направление остаётся вашим (настройка «Против импульса»). Строже: выше ADX, больше разрыв DI, больше свечи, меньше свечей подряд.', 'Profile 1–4 sind die bisherigen geprüften Kombinationen, sie arbeiten gegen den Impuls. Profile 5–9 sind Strenge-Stufen: die Richtung bleibt Ihre (Einstellung „Gegen den Impuls“). Strenger: höherer ADX, größerer DI-Abstand, größere Kerzen, weniger Kerzen in Folge.', 'Profiles 1–4 are the former tested combinations, against the impulse. Profiles 5–9 are strictness levels: direction stays yours ("Against the impulse" setting). Stricter: higher ADX, bigger DI gap, bigger candles, fewer candles in a row.'),
      L('Как включить: нажмите один профиль вверху. Пока профиль включён, его значения заменяют такие же настройки ниже на странице; экспирация и таймфрейм остаются вашими. Без профиля работают ваши настройки. Несколько профилей дают сигнал, если сработал любой; для наблюдения лучше один.', 'Einschalten: oben ein Profil antippen. Solange es an ist, ersetzen seine Werte dieselben Einstellungen weiter unten; Ablaufzeit und Zeitrahmen bleiben Ihre. Ohne Profil gelten Ihre Einstellungen. Mehrere Profile geben ein Signal, wenn eines auslöst; zum Beobachten besser nur eines.', 'To switch on: tap one profile above. While it is on, its values replace the same settings further down; expiry and timeframe stay yours. Without a profile your settings apply. Several profiles signal when any fires; for observing use one.'),
      L('5 Очень часто: ADX от 20, DI от 2, тело от 0,3 ATR, до 8 свечей.', '5 Sehr oft: ADX ab 20, DI ab 2, Körper ab 0,3 ATR, bis 8 Kerzen.', '5 Very often: ADX from 20, DI from 2, body from 0.3 ATR, up to 8 candles.'),
      L('6 Часто: ADX от 20, DI от 3, тело от 0,5, до 7.', '6 Oft: ADX ab 20, DI ab 3, Körper ab 0,5, bis 7.', '6 Often: ADX from 20, DI from 3, body from 0.5, up to 7.'),
      L('7 Средне: ADX от 25, DI от 4, тело от 0,6, до 6.', '7 Mittel: ADX ab 25, DI ab 4, Körper ab 0,6, bis 6.', '7 Medium: ADX from 25, DI from 4, body from 0.6, up to 6.'),
      L('8 Строже: ADX от 25, DI от 5, тело от 0,8, до 5, обычная настройка.', '8 Strenger: ADX ab 25, DI ab 5, Körper ab 0,8, bis 5, Standard.', '8 Stricter: ADX from 25, DI from 5, body from 0.8, up to 5, default.'),
      L('9 Строго: ADX от 30, DI от 7, тело от 0,9, до 5.', '9 Streng: ADX ab 30, DI ab 7, Körper ab 0,9, bis 5.', '9 Strict: ADX from 30, DI from 7, body from 0.9, up to 5.'),
      L('Строже — не значит прибыльнее: см. таблицу проверки. Проверяйте только на демо.', 'Strenger heißt nicht profitabler: siehe Prüftabelle. Nur auf Demo testen.', 'Stricter does not mean more profitable: see the test table. Test on demo only.'),
    ],
  }],
  n_sharp: [{
    title: L('Инструкция: уровни строгости', 'Anleitung: Strenge-Stufen', 'Guide: strictness levels'),
    body: [
      L('Во всех профилях запрет позднего сигнала: %K ушёл за линию не больше чем на 20, а RSI отошёл от экстремума не больше чем на 10. Идея: серия свечей в одну сторону, затем стохастик выходит из зоны — сигнал на отскок. Строже: длиннее серия, дальше зона, меньше ожидание после серии.', 'In allen Profilen Sperre später Signale: %K höchstens 20 über die Linie hinaus, RSI höchstens 10 vom Extrem entfernt. Idee: Eine Kerzenserie in eine Richtung, dann verlässt der Stochastik seine Zone – Signal auf den Rücksprung. Strenger: längere Serie, weitere Zone, kürzere Wartezeit nach der Serie.', 'In all profiles late signals are blocked: %K at most 20 past the line, RSI at most 10 off its extreme. Idea: a series of candles one way, then the Stochastic leaves its zone – signal for a rebound. Stricter: longer series, wider zone, shorter wait after the series.'),
      L('Как включить: нажмите один профиль вверху. Пока профиль включён, его значения заменяют такие же настройки ниже на странице; экспирация и таймфрейм остаются вашими. Без профиля работают ваши настройки. Несколько профилей дают сигнал, если сработал любой; для наблюдения лучше один.', 'Einschalten: oben ein Profil antippen. Solange es an ist, ersetzen seine Werte dieselben Einstellungen weiter unten; Ablaufzeit und Zeitrahmen bleiben Ihre. Ohne Profil gelten Ihre Einstellungen. Mehrere Profile geben ein Signal, wenn eines auslöst; zum Beobachten besser nur eines.', 'To switch on: tap one profile above. While it is on, its values replace the same settings further down; expiry and timeframe stay yours. Without a profile your settings apply. Several profiles signal when any fires; for observing use one.'),
      L('1 Очень часто: серия от 3 свечей, зона 30/70, ожидание 15 свечей.', '1 Sehr oft: Serie ab 3 Kerzen, Zone 30/70, Wartezeit 15 Kerzen.', '1 Very often: series from 3 candles, zone 30/70, wait 15 candles.'),
      L('2 Часто: серия от 3, зона 25/75, ожидание 10.', '2 Oft: Serie ab 3, Zone 25/75, Wartezeit 10.', '2 Often: series from 3, zone 25/75, wait 10.'),
      L('3 Средне: серия от 4, зона 20/80, ожидание 10. Это обычные настройки стратегии, с него лучше начать.', '3 Mittel: Serie ab 4, Zone 20/80, Wartezeit 10. Die normalen Einstellungen, guter Start.', '3 Medium: series from 4, zone 20/80, wait 10. The usual settings, a good start.'),
      L('4 Строже: серия от 5, зона 20/80, ожидание 8.', '4 Strenger: Serie ab 5, Zone 20/80, Wartezeit 8.', '4 Stricter: series from 5, zone 20/80, wait 8.'),
      L('5 Строго: серия от 5, зона 15/85, ожидание 5.', '5 Streng: Serie ab 5, Zone 15/85, Wartezeit 5.', '5 Strict: series from 5, zone 15/85, wait 5.'),
      L('6 С подтверждением RSI: как «Средне», но для CALL RSI не выше 45, для PUT не ниже 55.', '6 Mit RSI-Bestätigung: wie „Mittel“, aber RSI für CALL höchstens 45, für PUT mindestens 55.', '6 With RSI confirmation: like "Medium" but RSI at most 45 for CALL, at least 55 for PUT.'),
      L('Строже — не значит прибыльнее: см. таблицу проверки. Проверяйте только на демо.', 'Strenger heißt nicht profitabler: siehe Prüftabelle. Nur auf Demo testen.', 'Stricter does not mean more profitable: see the test table. Test on demo only.'),
    ],
  }],
  n_trendpull: [{
    title: L('Инструкция: уровни строгости', 'Anleitung: Strenge-Stufen', 'Guide: strictness levels'),
    body: [
      L('Во всех профилях: сигнал только на первой свече по тренду от дна отката, и к входу цена вернула не больше половины отката (настройки «Только первая свеча» и «Вернул от отката не больше»). Идея: вход по тренду, когда откат закончился. Строже: уже допустимая глубина отката, короче откат, больше импульс, больше места до прошлого экстремума, меньше сигнальная свеча.', 'In allen Profilen: Signal nur auf der ersten Trendkerze vom Rücklauf-Ende, und beim Einstieg ist höchstens die Hälfte des Rücklaufs zurückgewonnen (Einstellungen „Nur erste Kerze“ und „Vom Rücklauf zurück höchstens“). Idee: Einstieg im Trend, wenn der Rücklauf beendet ist. Strenger: engere Rücklauftiefe, kürzerer Rücklauf, größerer Impuls, mehr Platz zum letzten Extrem, kleinere Signalkerze.', 'In all profiles: signal only on the first with-trend candle from the pullback end, with at most half of the pullback won back at entry (settings "First candle only" and "Won back at most"). Idea: entry with the trend once the pullback is over. Stricter: narrower pullback depth, shorter pullback, bigger impulse, more room to the last extreme, smaller signal candle.'),
      L('Как включить: нажмите один профиль вверху. Пока профиль включён, его значения заменяют такие же настройки ниже на странице; экспирация и таймфрейм остаются вашими. Без профиля работают ваши настройки. Несколько профилей дают сигнал, если сработал любой; для наблюдения лучше один.', 'Einschalten: oben ein Profil antippen. Solange es an ist, ersetzen seine Werte dieselben Einstellungen weiter unten; Ablaufzeit und Zeitrahmen bleiben Ihre. Ohne Profil gelten Ihre Einstellungen. Mehrere Profile geben ein Signal, wenn eines auslöst; zum Beobachten besser nur eines.', 'To switch on: tap one profile above. While it is on, its values replace the same settings further down; expiry and timeframe stay yours. Without a profile your settings apply. Several profiles signal when any fires; for observing use one.'),
      L('1 Очень часто: глубина 23,6–78,6 %, откат до 8 свечей, импульс от 1 ATR, место от 0,2 ATR, свеча до 2,5 ATR.', '1 Sehr oft: Tiefe 23,6–78,6 %, Rücklauf bis 8 Kerzen, Impuls ab 1 ATR, Platz ab 0,2 ATR, Kerze bis 2,5 ATR.', '1 Very often: depth 23.6–78.6 %, pullback up to 8 candles, impulse from 1 ATR, room from 0.2 ATR, candle up to 2.5 ATR.'),
      L('2 Часто: глубина 30–70 %, откат до 6, импульс от 1,5, место от 0,3, свеча до 2.', '2 Oft: Tiefe 30–70 %, Rücklauf bis 6, Impuls ab 1,5, Platz ab 0,3, Kerze bis 2.', '2 Often: depth 30–70 %, pullback up to 6, impulse from 1.5, room from 0.3, candle up to 2.'),
      L('3 Средне: глубина 38,2–61,8 %, откат до 5, импульс от 2, место от 0,5, свеча до 1,5. Это обычные настройки стратегии.', '3 Mittel: Tiefe 38,2–61,8 %, Rücklauf bis 5, Impuls ab 2, Platz ab 0,5, Kerze bis 1,5. Die normalen Einstellungen.', '3 Medium: depth 38.2–61.8 %, pullback up to 5, impulse from 2, room from 0.5, candle up to 1.5. The usual settings.'),
      L('4 Строже: откат до 4, импульс от 2,5, место от 0,7, свеча до 1,2.', '4 Strenger: Rücklauf bis 4, Impuls ab 2,5, Platz ab 0,7, Kerze bis 1,2.', '4 Stricter: pullback up to 4, impulse from 2.5, room from 0.7, candle up to 1.2.'),
      L('5 Строго: откат до 3, импульс от 3, место от 1, свеча до 1,2, ADX от 20. Сигналы очень редкие.', '5 Streng: Rücklauf bis 3, Impuls ab 3, Platz ab 1, Kerze bis 1,2, ADX ab 20. Sehr seltene Signale.', '5 Strict: pullback up to 3, impulse from 3, room from 1, candle up to 1.2, ADX from 20. Very rare signals.'),
      L('Строже — не значит прибыльнее: см. таблицу проверки. Проверяйте только на демо.', 'Strenger heißt nicht profitabler: siehe Prüftabelle. Nur auf Demo testen.', 'Stricter does not mean more profitable: see the test table. Test on demo only.'),
    ],
  }],
}, LABELS = {}, OWN_LOGIC = ['n_zone', 'n_scrma', 'n_algflat', 'n_katy', 'n_fxedge', 'n_alligator', 'n_stochx', 'n_macross', 'n_tweezer', 'n_spike5', 'n_levelrev', 'n_deeprev', 'n_strongtrend', 'n_trendpull', 'n_levelstoch', 'n_lsweather', 'n_bbrsi', 'n_adxonly', 'n_serrev', 'n_trend15', 'n_preclose', 'n_fractal', 'n_market', 'n_emastart', 'n_run', 'n_pin'];
// Move start: EMA slope (user 15.11.2026).
LABELS.n_emastart = {
  es_mode: L('Режим сигнала', 'Signalart', 'Signal mode'), es_tf: L('Таймфрейм скользящей', 'Zeitrahmen des Durchschnitts', 'Moving average timeframe'),
  es_ma: L('Тип скользящей', 'Art des Durchschnitts', 'Moving average type'), es_period: L('Скользящая: период', 'Durchschnitt: Periode', 'Moving average period'),
  es_bars: L('Наклон считается за … свечей', 'Neigung über … Kerzen', 'Slope over … candles'),
  es_slope: L('Наклон не меньше, % от ATR (100 % = одна средняя свеча)', 'Neigung mindestens, % eines ATR (100 % = eine mittlere Kerze)', 'Slope at least, % of an ATR (100 % = one average candle)'),
  es_side: L('Цена по сторону движения от линии', 'Preis auf der Bewegungsseite der Linie', 'Price on the move side of the line'),
  es_adx: L('ADX не меньше (0 = выкл)', 'ADX mindestens (0 = aus)', 'ADX at least (0 = off)'), es_adx_period: L('ADX: период', 'ADX: Periode', 'ADX period'),
  es_fresh: L('Свежесть: закрытие не дальше … ATR от линии (0 = выкл)', 'Frische: Schluss höchstens … ATR von der Linie (0 = aus)', 'Freshness: close at most … ATR from the line (0 = off)'),
  es_fast: L('Быстрая EMA (куда откатывает)', 'Schnelle EMA (Rücklauf-Ziel)', 'Fast EMA (pullback target)'), es_pull: L('Откат за последние … свечей', 'Rücklauf in den letzten … Kerzen', 'Pullback within the last … candles'),
  es_ext: L('Вход не дальше … ATR от быстрой EMA', 'Einstieg höchstens … ATR von der schnellen EMA', 'Entry at most … ATR from the fast EMA'),
  es_confirm: L('Подтверждение на графике входа (режим «Тренд»)', 'Bestätigung im Einstiegschart (Modus „Trend“)', 'Confirmation on the entry chart ("Trend" mode)'),
  es_buy: L('Сигналы CALL', 'CALL-Signale', 'CALL signals'), es_sell: L('Сигналы PUT', 'PUT-Signale', 'PUT signals') };
// 19.11.2026: candle series with the trend (3 modes) and reversal after an impulse (pin bar).
const L3 = (r, d, e) => L(r, d, e);
LABELS.n_run = {
  rs_chaos_on: L3('Фильтр пилы включён', 'Säge-Filter an', 'Saw filter on'), rs_chaos: L3('Пила: макс. доля смен цвета свечей M1 и M5 (0 = выкл)', 'Säge: max. Anteil Farbwechsel M1 und M5 (0 = aus)', 'Saw: max share of colour changes on M1 and M5 (0 = off)'), rs_chaos_n: L3('Пила: окно, свечей', 'Säge: Fenster, Kerzen', 'Saw: window, candles'),
  rs_m_run: L3('Режим «серия свечей» включён', 'Modus „Kerzenserie“ an', '"Candle series" mode on'), rs_tf: L3('Таймфрейм свечей', 'Kerzen-Zeitrahmen', 'Candle timeframe'),
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), rs_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), rs_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals'),
  rs_min: L3('Свечей одного цвета подряд', 'Kerzen einer Farbe in Folge', 'Candles of one colour in a row'),
  rs_atr: L3('Тело каждой свечи серии минимум, ATR', 'Körper jeder Serienkerze mindestens, ATR', 'Body of every series candle at least, ATR'),
  rs_adx_on: L3('DI по сигналу (обязательно)', 'DI mit dem Signal (Pflicht)', 'DI with the signal (required)'), rs_adx_min: L3('ADX не меньше (0 = выкл)', 'ADX mindestens (0 = aus)', 'ADX at least (0 = off)'),
  rs_room: L3('До ближайшей зоны против сигнала не меньше … ATR (0 = выкл)', 'Bis zur nächsten Zone gegen das Signal mindestens … ATR (0 = aus)', 'To the nearest zone against the signal at least … ATR (0 = off)'),
  rs_series: L3('Фильтр серии свечей (выкл = сигнал только по пересечению EMA)', 'Kerzenserien-Filter (aus = Signal nur bei EMA-Kreuzung)', 'Candle series filter (off = signal on the EMA cross only)'),
  rs_cross: L3('Сигнал на пересечении EMA (серия — только фильтр)', 'Signal bei EMA-Kreuzung (Serie nur Filter)', 'Signal on the EMA cross (series only a filter)'),
  rs_cross_after: L3('Сигнал через … свечей после пересечения (0 = на самой свече)', 'Signal … Kerzen nach der Kreuzung (0 = auf der Kerze selbst)', 'Signal … candles after the cross (0 = on the cross candle)'),
  rs_cross_fast: L3('Быстрая EMA, период', 'Schnelle EMA, Periode', 'Fast EMA period'), rs_cross_slow: L3('Медленная EMA, период', 'Langsame EMA, Periode', 'Slow EMA period'),
  rs_m_zone: L3('Режим «от зоны поддержки/сопротивления» включён', 'Modus „von der Zone“ an', '"From the zone" mode on'), rs_z_tf: L3('Таймфрейм свечей', 'Kerzen-Zeitrahmen', 'Candle timeframe'),
  rs_z_exp: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), rs_z_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), rs_z_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals'),
  rs_z_n: L3('Свечей от зоны подряд (ровно)', 'Kerzen von der Zone in Folge (genau)', 'Candles off the zone in a row (exactly)'), rs_z_touch: L3('Касаний зоны минимум', 'Zonenberührungen mindestens', 'Zone touches at least'),
  rs_z_width: L3('Ширина зоны, ATR', 'Zonenbreite, ATR', 'Zone width, ATR'), rs_z_gap: L3('Касания не ближе … свечей друг к другу', 'Berührungen mindestens … Kerzen auseinander', 'Touches at least … candles apart'),
  rs_m_pull: L3('Режим «откат по тренду» включён', 'Modus „Rücklauf im Trend“ an', '"Pullback in trend" mode on'), rs_p_tf: L3('Таймфрейм свечей', 'Kerzen-Zeitrahmen', 'Candle timeframe'),
  rs_p_exp: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), rs_p_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), rs_p_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals'),
  rs_p_trend: L3('Свечей тренда минимум', 'Trendkerzen mindestens', 'Trend candles at least'), rs_p_max: L3('Свечей отката максимум', 'Rücklaufkerzen höchstens', 'Pullback candles at most'),
  rs_p_depth: L3('Глубина отката не больше, % от движения', 'Rücklauftiefe höchstens, % der Bewegung', 'Pullback depth at most, % of the move'),
  rs_p_di: L3('DI по сигналу (обязательно)', 'DI mit dem Signal (Pflicht)', 'DI with the signal (required)'), rs_p_adx: L3('ADX не меньше (0 = выкл)', 'ADX mindestens (0 = aus)', 'ADX at least (0 = off)') };
GROUPS.n_run = [
  { title: L3('Фильтр пилы (все режимы)', 'Säge-Filter (alle Modi)', 'Saw filter (all modes)'), desc: L3('Нет сигнала, если свечи чередуются красная/зелёная. 0,4 = не больше 4 смен цвета из 10.', 'Kein Signal, wenn Kerzen rot/grün wechseln. 0,4 = höchstens 4 von 10 Wechseln.', 'No signal when candles alternate red/green. 0.4 = at most 4 changes in 10.'), keys: ['rs_chaos_on', 'rs_chaos', 'rs_chaos_n'] },
  { title: L3('Режим: серия свечей', 'Modus: Kerzenserie', 'Mode: candle series'), desc: L3('Сигнал на N-й свече одного цвета подряд (ровно N). С пересечением EMA: триггер — пересечение на этой свече, серия ≥ N — фильтр.', 'Signal auf der N-ten Kerze einer Farbe (genau N). Mit EMA-Kreuzung: Auslöser = Kreuzung auf dieser Kerze, Serie ≥ N = Filter.', 'Signal on the N-th candle of one colour (exactly N). With EMA cross: trigger = cross on this candle, series ≥ N = filter.'), keys: ['rs_m_run', 'rs_tf', 'expiry', 'rs_buy', 'rs_sell', 'rs_min', 'rs_atr', 'rs_adx_on', 'rs_adx_min', 'rs_room', 'rs_cross', 'rs_series', 'rs_cross_after', 'rs_cross_fast', 'rs_cross_slow'] },
  { title: L3('Режим: от зоны поддержки/сопротивления', 'Modus: von der Zone', 'Mode: from the zone'), desc: L3('Серия ровно N свечей от зоны, где цена разворачивалась несколько раз. ADX не используется.', 'Serie von genau N Kerzen von einer Zone, an der der Preis mehrmals drehte. Kein ADX.', 'A series of exactly N candles off a zone where price turned several times. No ADX.'), keys: ['rs_m_zone', 'rs_z_tf', 'rs_z_exp', 'rs_z_buy', 'rs_z_sell', 'rs_z_n', 'rs_z_touch', 'rs_z_width', 'rs_z_gap'] },
  { title: L3('Режим: откат по тренду', 'Modus: Rücklauf im Trend', 'Mode: pullback in trend'), desc: L3('Серия тренда, 1…N свечей отката не глубже порога, затем свеча в сторону тренда.', 'Trendserie, 1…N Rücklaufkerzen bis zur Tiefe, dann eine Kerze in Trendrichtung.', 'Trend series, 1…N pullback candles within the depth, then a candle with the trend.'), keys: ['rs_m_pull', 'rs_p_tf', 'rs_p_exp', 'rs_p_buy', 'rs_p_sell', 'rs_p_trend', 'rs_p_max', 'rs_p_depth', 'rs_p_di', 'rs_p_adx'] },
];
HELP.n_run = [{ title: L3('Описание стратегии', 'Strategiebeschreibung', 'Strategy description'), body: [
  L3('Три независимых режима, у каждого свой таймфрейм, экспирация, CALL/PUT и фильтры. Если два режима на одной свече дали разные направления — сигнала нет. M5/M15 проверяются только в момент закрытия своей свечи. В причине — расстояние до ближайшей точки разворота против сигнала (в ATR) и DI. На истории (OTC): серия с запасом 2–4 ATR 51–56 %, зоны ≈ 50 %, откат M15 52–55 %. Это не доказательство.',
    'Drei unabhängige Modi mit eigenem Zeitrahmen, Ablauf, CALL/PUT und Filtern. Geben zwei Modi auf einer Kerze verschiedene Richtungen – kein Signal. M5/M15 nur beim Schluss ihrer Kerze. Im Grund: Abstand zum nächsten Wendepunkt gegen das Signal (ATR) und DI. Historie (OTC): Serie mit 2–4 ATR Raum 51–56 %, Zonen ≈ 50 %, Rücklauf M15 52–55 %. Kein Beweis.',
    'Three independent modes, each with its own TF, expiry, CALL/PUT and filters. Opposite directions on one candle = no signal. M5/M15 only at their candle close. The reason shows the distance to the nearest swing against the signal (ATR) and DI. History (OTC): series with 2–4 ATR room 51–56 %, zones ≈ 50 %, M15 pullback 52–55 %. Not proof.')] }];
LABELS.n_stochx = {
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), st_k: L3('%K, период', '%K Periode', '%K period'), st_ks: L3('%K, сглаживание', '%K Glättung', '%K smoothing'), st_d: L3('%D, период', '%D Periode', '%D period'),
  st_hi: L3('Верхняя зона (PUT), выше …', 'Obere Zone (PUT), über …', 'Upper zone (PUT), above …'), st_lo: L3('Нижняя зона (CALL), ниже …', 'Untere Zone (CALL), unter …', 'Lower zone (CALL), below …'),
  st_strict: L3('Строгая зона: само пересечение тоже за границей (обе линии)', 'Strenge Zone: auch die Kreuzung jenseits der Grenze', 'Strict zone: the cross itself beyond the level'),
  st_engulf: L3('Свеча сигнала — поглощение в сторону сигнала', 'Signalkerze = Engulfing', 'Signal candle = engulfing'),
  st_confirm: L3('Ждать разворота: сигнал на следующей свече, когда обе линии уже повернули', 'Auf Umkehr warten (nächste Kerze, beide Linien gedreht)', 'Wait for the turn (next candle, both lines turned)'),
  st_macd: L3('Подтверждение MACD (что именно — две кнопки ниже)', 'MACD-Bestätigung (was genau – zwei Schalter unten)', 'MACD confirmation (what exactly – two switches below)'),
  st_mzero: L3('MACD: гистограмма пересекла 0 в сторону сигнала', 'MACD: Histogramm kreuzt 0 in Signalrichtung', 'MACD: histogram crosses 0 in the signal direction'),
  st_mcross: L3('MACD: линии MACD пересеклись (MACD через сигнальную)', 'MACD: Linien gekreuzt (MACD über Signal)', 'MACD: lines crossed (MACD through signal)'),
  st_mf: L3('MACD: быстрая', 'MACD schnell', 'MACD fast'), st_ms: L3('MACD: медленная', 'MACD langsam', 'MACD slow'), st_mg: L3('MACD: сигнальная', 'MACD Signal', 'MACD signal'),
  st_mwin: L3('MACD ждёт стохастик не дольше … свечей', 'MACD wartet höchstens … Kerzen', 'MACD waits at most … candles'),
  st_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), st_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals') };
GROUPS.n_stochx = [
  { title: L3('Общие', 'Allgemein', 'General'), desc: L3('Таймфрейм поиска — таймфрейм стратегии (M2 по умолчанию). Вход — на закрытии свечи пересечения.', 'Such-ZR = ZR der Strategie.', 'Search TF = strategy TF.'), keys: ['expiry', 'st_buy', 'st_sell'] },
  { title: L3('Стохастик', 'Stochastik', 'Stochastic'), desc: L3('%K пересекает %D только в крайней зоне: оба выше верхней границы — PUT, оба ниже нижней — CALL. Границы можно ставить 85/15, 90/10 и т. д.', '%K kreuzt %D nur in der Extremzone.', '%K crosses %D only in the extreme zone.'), keys: ['st_strict', 'st_confirm', 'st_engulf', 'st_hi', 'st_lo', 'st_k', 'st_ks', 'st_d', 'st_macd', 'st_mzero', 'st_mcross', 'st_mf', 'st_ms', 'st_mg', 'st_mwin'] },
];
LABELS.n_macross = {
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), ma_tf: L3('Таймфрейм входа', 'Einstiegs-ZR', 'Entry TF'), ma_type: L3('Тип скользящих', 'MA-Typ', 'MA type'),
  ma_fast: L3('Быстрая скользящая, длина', 'Schnelle MA, Länge', 'Fast MA length'), ma_slow: L3('Медленная скользящая, длина', 'Langsame MA, Länge', 'Slow MA length'),
  ma_m15ok: L3('Разворот M15 пропускать: нет сигнала, если M15 повернул только на последней свече', 'M15-Umkehr überspringen', 'Skip a fresh M15 turn'),
  ma_m15age: L3('M15 держит направление 2–3 свечи (не свежий и не старый)', 'M15 seit 2–3 Kerzen in Richtung', 'M15 in direction for 2–3 candles'), ma_prev: L3('Перед пересечением есть свеча цвета сигнала', 'Vor der Kreuzung eine Kerze in Signalfarbe', 'A signal-coloured candle before the cross'),
  ma_saw_on: L3('Отсекать пилу (на таймфрейме триггера)', 'Säge ausfiltern', 'Filter out saw'), ma_saw: L3('Пила: цена прошла по прямой не меньше … % пути', 'Säge: mind. … % gerade', 'Saw: at least … % straight'), ma_saw_n: L3('Пила: за последние … свечей', 'Säge: letzte … Kerzen', 'Saw: last … candles'),
  ma_atr_on: L3('Живой рынок по ATR', 'Lebendiger Markt (ATR)', 'Live market (ATR)'), ma_atr: L3('ATR не меньше … × своего среднего за 50 свечей', 'ATR mind. … × Mittel (50)', 'ATR at least … x its 50-candle average'),
  ma_trade: L3('Торговать: TREND — только по тренду, FLAT — только в боковике (при выборе M5/M15 выключаются сами, при уходе с FLAT — включаются), ALL — везде (тренд/боковик по ADX 14 на таймфрейме стратегии)', 'Handeln: TREND – nur im Trend, FLAT – nur Seitwärts, ALL – überall (ADX 14)', 'Trade: TREND – only in a trend, FLAT – only sideways, ALL – both (ADX 14)'),
  ma_adx: L3('Тренд, если ADX от …, ниже — боковик', 'Trend ab ADX …, darunter seitwärts', 'Trend if ADX from …, below = sideways'),
  ma_mode: L3('Режим: NEW — с проверками свечи и ранним сигналом, CLASSIC — первая версия (только пересечение + фильтры), BOTH — оба сразу (карточка CLASSIC с меткой «КЛАССИКА»)', 'Modus: NEW / CLASSIC (erste Version)', 'Mode: NEW / CLASSIC (first version)'), ma_m2f: L3('Фильтр M2 (когда триггер не M2)', 'Filter M2', 'M2 filter'),
  ma_early: L3('Ранний сигнал: за … с до закрытия свечи пересечения (0 = только по закрытию)', 'Frühes Signal: … s vor Schluss der Kreuzungskerze (0 = nur beim Schluss)', 'Early signal: … s before the cross candle closes (0 = only at the close)'),
  ma_body: L3('Свеча пересечения не меньше … ATR (отсекает «доджи»-пересечения, 0 = выкл)', 'Kreuzungskerze mind. … ATR', 'Cross candle at least … ATR'),
  ma_m5: L3('Подтверждение M5', 'Bestätigung M5', 'Confirm M5'), ma_m15: L3('Подтверждение M15', 'Bestätigung M15', 'Confirm M15'),
  ma_rsi: L3('Фильтр RSI', 'RSI-Filter', 'RSI filter'), ma_rsi_n: L3('Период RSI', 'RSI-Periode', 'RSI period'),
  ma_rsi_mid: L3('CALL: RSI не ниже … (PUT: не выше 100 − …)', 'CALL: RSI mindestens … (PUT: höchstens 100 − …)', 'CALL: RSI at least … (PUT: at most 100 − …)'),
  ma_rsi_max: L3('CALL: RSI не выше … (перекупленность; PUT: не ниже 100 − …)', 'CALL: RSI höchstens … (PUT: mindestens 100 − …)', 'CALL: RSI at most … (PUT: at least 100 − …)'),
  ma_vol_min: L3('Свечи не меньше: ATR M1 от … % цены (0 = выкл)', 'Kerzen mind.: ATR M1 ab … % vom Preis (0 = aus)', 'Candles at least: ATR M1 from … % of price (0 = off)'),
  ma_vol_max: L3('Свечи не больше: ATR M1 до … % цены (0 = выкл)', 'Kerzen höchstens: ATR M1 bis … % (0 = aus)', 'Candles at most: ATR M1 up to … % of price (0 = off)'),
  ma_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), ma_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals') };
GROUPS.n_macross = [
  { title: L3('Размер свечей (ATR)', 'Kerzengröße (ATR)', 'Candle size (ATR)'), desc: L3('ATR — средний размер минутной свечи в % от цены (виден в радаре у каждой пары). До 0,005 % — мёртвый рынок, 0,005–0,03 % — вялый, 0,03–0,1 % — нормальный, от 0,1 % — очень резкий. «Не меньше» убирает сигналы на мелком флэте, «не больше» — на слишком резких рывках. По истории (10 дней OTC): мелкие свечи не хуже среднего (49 %), самые крупные — хуже всех (43,5 %), лучше всего было 0,035–0,08 % (53 %, но выборка маленькая).', 'ATR = mean M1 candle size in % of price. History: smallest not worse (49 %), largest worst (43.5 %).', 'ATR = mean M1 candle size in % of price. History: smallest not worse (49 %), largest worst (43.5 %).'), keys: ['ma_vol_min', 'ma_vol_max'] },
  { title: L3('Общие', 'Allgemein', 'General'), desc: L3('', '', ''), keys: ['expiry', 'ma_mode', 'ma_trade', 'ma_adx', 'ma_early', 'ma_buy', 'ma_sell'] },
  { title: L3('Скользящие', 'Gleitende Durchschnitte', 'Moving averages'), desc: L3('Вход — пересечение быстрой и медленной на таймфрейме входа. На M5 / M15 те же скользящие должны смотреть в ту же сторону (быстрая выше медленной для CALL).', 'Einstieg = Kreuzung; M5/M15 müssen in dieselbe Richtung zeigen.', 'Entry = cross; M5/M15 must point the same way.'), keys: ['ma_type', 'ma_fast', 'ma_slow', 'ma_body', 'ma_saw_on', 'ma_saw', 'ma_saw_n', 'ma_atr_on', 'ma_atr', 'ma_m2f', 'ma_m5', 'ma_m15', 'ma_m15ok', 'ma_m15age', 'ma_prev'] },
  { title: L3('RSI', 'RSI', 'RSI'), desc: L3('RSI считается на таймфрейме входа по свече пересечения. CALL — только если RSI от 50 до 70 (импульс вверх, но ещё не перекуплен), PUT — от 30 до 50.', 'RSI auf dem Einstiegs-ZR: CALL bei 50–70, PUT bei 30–50.', 'RSI on the entry TF: CALL at 50–70, PUT at 30–50.'), keys: ['ma_rsi', 'ma_rsi_n', 'ma_rsi_mid', 'ma_rsi_max'] },
];
HELP.n_macross = [{ title: L3('История', 'Historie', 'History'), body: [
  L3('EMA 2/5 на M2, история OTC 16,7 дня, все пары: без подтверждения ~50 %, с M5, M15 или обоими — 49–51 % на экспирации 2, 4 и 6 мин. SMA так же. Два правила вместе («M15 держит направление 2–3 свечи» + «перед пересечением свеча цвета сигнала»): ~93 в день, на 2 мин 54 / 55 %, на 4–6 мин ~50 %. Найдено перебором ~10 вариантов, не доказано — перепроверить через неделю. Это не вероятность успеха.',
    'EMA 2/5 M2, OTC-Historie: 49–51 % mit jeder Bestätigung. Keine Erfolgswahrscheinlichkeit.', 'EMA 2/5 M2, OTC history: 49–51 % with any confirmation. Not a success probability.')] }];
HELP.n_alligator = [{ title: L3('История', 'Historie', 'History'), body: [L3('История OTC 19,5 дня, все пары, M1: WAKE (13/8, 8/5, 5/3) ~480 в день, 50–51 % на 1–5 мин; LT ~2000 в день, ~50 %. Быстрые 8/5, 5/3, 3/2 — так же. Это не вероятность успеха, преимущества на истории нет.', 'OTC-Historie M1: ~50 %. Keine Erfolgswahrscheinlichkeit.', 'OTC history M1: ~50 %. Not a success probability.')] }];
LABELS.n_alligator = {
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), al_mode: L3('Сигнал: WAKE = губы × зубы и линии раскрываются, LT = только губы × зубы', 'WAKE = Lippen × Zähne + Fächer, LT = nur Lippen × Zähne', 'WAKE = lips × teeth + fan, LT = lips × teeth only'),
  al_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), al_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals'),
  al_jaw: L3('Челюсть, длина', 'Kiefer, Länge', 'Jaw length'), al_jaw_s: L3('Челюсть, сдвиг', 'Kiefer, Versatz', 'Jaw shift'),
  al_teeth: L3('Зубы, длина', 'Zähne, Länge', 'Teeth length'), al_teeth_s: L3('Зубы, сдвиг', 'Zähne, Versatz', 'Teeth shift'),
  al_lips: L3('Губы, длина', 'Lippen, Länge', 'Lips length'), al_lips_s: L3('Губы, сдвиг', 'Lippen, Versatz', 'Lips shift') };
GROUPS.n_alligator = [
  { title: L3('Общие', 'Allgemein', 'General'), desc: L3('Таймфрейм — галочка вверху (M1 по умолчанию).', 'Zeitrahmen oben (M1).', 'Timeframe above (M1).'), keys: ['expiry', 'al_mode', 'al_buy', 'al_sell'] },
  { title: L3('Аллигатор', 'Alligator', 'Alligator'), desc: L3('Сглаженные средние (SMMA) по середине свечи со сдвигом вперёд. Стандарт 13/8, 8/5, 5/3.', 'SMMA des Medianpreises, versetzt. Standard 13/8, 8/5, 5/3.', 'SMMA of the median price, shifted. Default 13/8, 8/5, 5/3.'), keys: ['al_jaw', 'al_jaw_s', 'al_teeth', 'al_teeth_s', 'al_lips', 'al_lips_s'] },
];
LABELS.n_scrma = {
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), sm_ma10: L3('MA10', 'MA10', 'MA10'), sm_ma20: L3('MA20', 'MA20', 'MA20'), sm_ma50: L3('MA50', 'MA50', 'MA50'), sm_ma100: L3('MA100', 'MA100', 'MA100'),
  sm_m1: L3('M1', 'M1', 'M1'), sm_m5: L3('M5', 'M5', 'M5'), sm_m15: L3('M15', 'M15', 'M15'), sm_m30: L3('M30', 'M30', 'M30'), sm_h1: L3('H1', 'H1', 'H1'), sm_h4: L3('H4', 'H4', 'H4'), sm_d1: L3('D1', 'D1', 'D1'), sm_strict: L3('Строго: каждая MA ещё и наклонена в сторону сигнала (▲▲ и больше)', 'Streng: jede MA auch geneigt (▲▲+)', 'Strict: every MA also sloping (▲▲+)'),
  sm_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), sm_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals') };
GROUPS.n_scrma = [
  { title: L3('Общие', 'Allgemein', 'General'), desc: L3('Сигнал, когда выбранные скользящие (как строки MA в скринере) на выбранных таймфреймах все смотрят в одну сторону. Приходит один раз, когда картина выстроилась; пока держится — не повторяется.', 'Signal, wenn die gewählten MAs auf M1, M5 (und M15) in eine Richtung zeigen.', 'Signal when the chosen MAs on M1, M5 (and M15) all point one way.'), keys: ['expiry', 'sm_buy', 'sm_sell'] },
  { title: L3('Какие MA и таймфреймы', 'Welche MAs und Zeitrahmen', 'Which MAs and timeframes'), desc: L3('MA — простые скользящие, как в скринере: ▲ = цена выше MA; «строго» = ещё и MA смотрит в ту же сторону.', 'SMA wie im Screener.', 'SMAs as in the screener.'), keys: ['sm_ma10', 'sm_ma20', 'sm_ma50', 'sm_ma100', 'sm_strict'] },
  { title: L3('Таймфреймы', 'Zeitrahmen', 'Timeframes'), desc: L3('Включите таймфреймы, которые должны смотреть в одну сторону: например только M1 + M5, или M1 + M5 + M15, или добавить M30 и H1.', 'Zeitrahmen wählen, die gleich zeigen müssen.', 'Choose the timeframes that must agree.'), keys: ['sm_m1', 'sm_m5', 'sm_m15', 'sm_m30', 'sm_h1', 'sm_h4', 'sm_d1'] },
];
HELP.n_scrma = [{ title: L3('Важно', 'Wichtig', 'Important'), body: [L3('По просьбе пользователя сделано без бэктеста. Похожие проверки (согласие M1 + M5 + M15 в скринере) давали около 50 % на OTC и 48–49 % на реальных парах. Это не вероятность успеха.', 'Ohne Backtest. Ähnliche Tests ≈ 50 %.', 'No backtest. Similar tests ≈ 50 %.')] }];
LABELS.n_algflat = {
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'),
  af_far: L3('Поздно: не давать сигнал, если цена дальше … ATR от челюсти (0 = выкл)', 'Zu spät: kein Signal, wenn Preis weiter als … ATR vom Kiefer (0 = aus)', 'Too late: no signal beyond … ATR from the jaw (0 = off)'),
  af_zone: L3('Зона разворота: CALL нет при стохастике 14/3/3 от … или Williams выше −(100−…); PUT наоборот (0 = выкл)', 'Umkehrzone: Stochastik ab … (0 = aus)', 'Reversal zone: stochastic from … (0 = off)'),
  af_flat: L3('Только после узкого флэта (выкл — любое раскрытие аллигатора)', 'Nur nach engem Seitwärtsmarkt', 'Only after a narrow range'),
  af_n: L3('Флэт: свечей', 'Seitwärts: Kerzen', 'Range: candles'),
  af_rng: L3('Флэт узкий: диапазон не больше … средних свечей', 'Enge Spanne: höchstens … Durchschnittskerzen', 'Narrow: range at most … average candles'),
  af_sleep: L3('Аллигатор спал (линии переплетены) на … % свечей флэта', 'Alligator schlief auf … % der Kerzen', 'Alligator asleep on … % of the candles'),
  af_brk: L3('Свеча закрылась за границей флэта (только в режиме «после флэта»)', 'Schluss außerhalb der Spanne', 'Close beyond the range'),
  af_col: L3('Свеча цвета сигнала', 'Kerze in Signalfarbe', 'Candle of the signal colour'),
  af_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), af_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals'),
  af_jaw: L3('Челюсть, длина', 'Kiefer, Länge', 'Jaw length'), af_jaw_s: L3('Челюсть, сдвиг', 'Kiefer, Versatz', 'Jaw shift'),
  af_teeth: L3('Зубы, длина', 'Zähne, Länge', 'Teeth length'), af_teeth_s: L3('Зубы, сдвиг', 'Zähne, Versatz', 'Teeth shift'),
  af_lips: L3('Губы, длина', 'Lippen, Länge', 'Lips length'), af_lips_s: L3('Губы, сдвиг', 'Lippen, Versatz', 'Lips shift') };
GROUPS.n_algflat = [
  { title: L3('Общие', 'Allgemein', 'General'), desc: L3('Сигнал — на первой свече, где линии аллигатора раскрылись в одну сторону после узкого флэта. Таймфрейм — галочка вверху (M1).', 'Signal bei der ersten Öffnung nach engem Seitwärtsmarkt.', 'Signal on the first opening after a narrow range.'), keys: ['expiry', 'af_far', 'af_zone', 'af_brk', 'af_col', 'af_buy', 'af_sell'] },
  { title: L3('Флэт', 'Seitwärts', 'Range'), desc: L3('Узкий боковик перед сигналом.', 'Enger Seitwärtsmarkt davor.', 'Narrow range before.'), keys: ['af_flat', 'af_n', 'af_rng', 'af_sleep'] },
  { title: L3('Аллигатор', 'Alligator', 'Alligator'), desc: L3('Стандарт 13/8, 8/5, 5/3.', 'Standard 13/8, 8/5, 5/3.', 'Standard 13/8, 8/5, 5/3.'), keys: ['af_jaw', 'af_jaw_s', 'af_teeth', 'af_teeth_s', 'af_lips', 'af_lips_s'] },
];
HELP.n_algflat = [{ title: L3('Как работает', 'Wie es funktioniert', 'How it works'), body: [L3('Перед сигналом: узкий флэт (по умолчанию 12 свечей, диапазон не больше 3 средних свечей), аллигатор спит. Сигнал: линии впервые раскрылись в одну сторону (губы > зубы > челюсть для CALL). Это не вероятность успеха.', 'Enge Spanne, dann Öffnung des Alligators.', 'Narrow range, then the Alligator opens.')] }];
LABELS.n_katy = {
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'),
  kt_st_on: L3('Стохастик: сигнал на пересечении %K и %D', 'Stochastik: Signal bei %K × %D', 'Stochastic: signal on %K × %D'),
  kt_sk: L3('Стохастик: %K', 'Stochastik %K', 'Stochastic %K'), kt_sks: L3('Стохастик: сглаживание', 'Stochastik Glättung', 'Stochastic slowing'), kt_sd: L3('Стохастик: %D', 'Stochastik %D', 'Stochastic %D'),
  kt_macd_on: L3('MACD: включён (вместе со стохастиком — только фильтр по стороне; без стохастика — сигнал на пересечении MACD)', 'MACD an', 'MACD on'),
  kt_mf: L3('MACD: быстрая', 'MACD schnell', 'MACD fast'), kt_ms: L3('MACD: медленная', 'MACD langsam', 'MACD slow'), kt_mg: L3('MACD: сигнальная', 'MACD Signal', 'MACD signal'),
  kt_win: L3('Пересечение MACD не старше … свечей (1 = на последней)', 'MACD-Kreuzung höchstens … Kerzen alt', 'MACD cross at most … candles old'),
  kt_wr: L3('Williams %R: период', 'Williams %R: Periode', 'Williams %R period'),
  kt_wr_hi: L3('Williams %R: перекупленность выше −…', 'Williams %R: überkauft über −…', 'Williams %R: overbought above −…'),
  kt_wr_lo: L3('Williams %R: перепроданность ниже −…', 'Williams %R: überverkauft unter −…', 'Williams %R: oversold below −…'),
  kt_cnd: L3('Свечей цвета сигнала подряд перед входом (0 = выкл)', 'Kerzen in Signalfarbe vor dem Einstieg (0 = aus)', 'Candles of the signal colour before entry (0 = off)'),
  kt_fr: L3('Фрактал указывает направление (снизу — CALL, сверху — PUT)', 'Fraktal zeigt die Richtung', 'Fractal points the direction'),
  kt_frw: L3('Сигнал на 2-й … свече после свечи фрактала (3 = на 2-й или 3-й)', 'Signal auf der 2. … Kerze nach dem Fraktal', 'Signal on the 2nd … candle after the fractal'),
  kt_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), kt_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals') };
GROUPS.n_katy = [
  { title: L3('Общие', 'Allgemein', 'General'), desc: L3('Свечи M1 (галочка таймфрейма вверху), экспирация 2 мин. Сигнал — на пересечении стохастика (или MACD, если стохастик выключен), когда остальные условия выполнены.', 'M1, 2 min.', 'M1, 2 min.'), keys: ['expiry', 'kt_cnd', 'kt_buy', 'kt_sell'] },
  { title: L3('MACD', 'MACD', 'MACD'), desc: L3('Как в видео: 11 / 12 / 8.', 'Wie im Video: 11/12/8.', 'As in the video: 11/12/8.'), keys: ['kt_macd_on', 'kt_mf', 'kt_ms', 'kt_mg', 'kt_win'] },
  { title: L3('Стохастик', 'Stochastik', 'Stochastic'), desc: L3('Стандарт 14 / 3 / 3. Сигнал — на свече, где %K пересёк %D.', 'Standard 14/3/3.', 'Standard 14/3/3.'), keys: ['kt_st_on', 'kt_sk', 'kt_sks', 'kt_sd'] },
  { title: L3('Williams %R', 'Williams %R', 'Williams %R'), desc: L3('Период 11; сигнал только в нейтральной зоне (между −80 и −20).', 'Periode 11, nur neutrale Zone.', 'Period 11, neutral zone only.'), keys: ['kt_wr', 'kt_wr_hi', 'kt_wr_lo'] },
  { title: L3('Фрактал', 'Fraktal', 'Fractal'), desc: L3('Стандартный фрактал (5 свечей). Последний подтверждённый фрактал: снизу — для CALL, сверху — для PUT.', 'Standard-Fraktal (5 Kerzen).', 'Standard fractal (5 candles).'), keys: ['kt_fr', 'kt_frw'] },
];
HELP.n_katy = [{ title: L3('Откуда', 'Herkunft', 'Source'), body: [L3('Стратегия из видео на YouTube (Williams %R 11, MACD 11/12/8, фрактал, M1, 2 мин). Это не вероятность успеха; результат на истории смотрите в «История».', 'Strategie aus einem YouTube-Video.', 'Strategy from a YouTube video.')] }];
LABELS.n_fxedge = {
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), fx_hours: L3('Часы (UTC+1): BEST = 2,3,14,15,17,21,22,23; NO_BAD = без 0,5,6,8,16; ALL = все', 'Stunden: BEST / NO_BAD / ALL', 'Hours: BEST / NO_BAD / ALL'),
  fx_pairs: L3('Пары: BEST = EUR/USD, GBP/USD, GBP/JPY, USD/JPY, EUR/GBP; ALL = все обычные', 'Paare: BEST / ALL', 'Pairs: BEST / ALL'),
  fx_rng: L3('Диапазон M15 за … часов', 'M15-Spanne der letzten … Stunden', 'M15 range of the last … hours'), fx_zone: L3('Край диапазона: верхние / нижние …', 'Rand der Spanne: oberste / unterste …', 'Range edge: top / bottom …'),
  fx_st: L3('Стохастик M5 за … (и 100 − …)', 'Stochastik M5 über … (und 100 − …)', 'Stochastic M5 beyond … (and 100 − …)'),
  fx_otc: L3('Эксперимент: также OTC-пары (на истории OTC ~50 %)', 'Experiment: auch OTC-Paare (~50 % in der Historie)', 'Experiment: OTC pairs too (~50 % in history)'),
  fx_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), fx_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals') };
GROUPS.n_fxedge = [
  { title: L3('Общие', 'Allgemein', 'General'), desc: L3('Только обычные пары (не OTC). Таймфрейм M1 — галочка вверху.', 'Nur normale Paare (kein OTC).', 'Regular pairs only (no OTC).'), keys: ['expiry', 'fx_hours', 'fx_pairs', 'fx_otc', 'fx_buy', 'fx_sell'] },
  { title: L3('Край диапазона', 'Rand der Spanne', 'Range edge'), desc: L3('Цена в крайней части диапазона M15, стохастик M5 в крайней зоне, на M1 разворотная свеча или пинцет → сигнал к середине диапазона.', 'Preis am Rand der M15-Spanne, Stoch M5 extrem, Umkehrkerze/Pinzette auf M1 → Richtung Mitte.', 'Price at the M15 range edge, stoch M5 extreme, reversal candle/tweezer on M1 → towards the middle.'), keys: ['fx_rng', 'fx_zone', 'fx_st'] },
];
HELP.n_fxedge = [{ title: L3('История', 'Historie', 'History'), body: [
  L3('Форекс OANDA, год (11.2025–11.2026), 10 пар, вход на закрытии свечи M1. Без отбора: 51,8 / 51,4 % на 15 мин (~178 в день). Часы и пары выбраны по 1-й половине года, проверены на 2-й: часы BEST + пары BEST + стохастик 90/10, 15 мин — 57,0 / 55,4 % (~10 в день); только часы BEST — 54,6 / 53,1 %. На OTC эта схема не работала (~50 %). Безубыток: выплата 80 % — 55,6 %, 85 % — 54 %, 92 % — 52 %. Это не вероятность успеха.',
    'Forex OANDA 1 Jahr, 10 Paare: beste Stunden + Paare + Stoch 90/10, 15 Min: 57,0 / 55,4 %. Auf OTC ~50 %.', 'Forex OANDA 1 year, 10 pairs: best hours + pairs + stoch 90/10, 15 min: 57.0 / 55.4 %. On OTC ~50 %.')] }];
LABELS.n_tweezer = {
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), tw_tf: L3('Таймфрейм пинцета', 'Zeitrahmen', 'Timeframe'), tw_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), tw_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals'),
  tw_tol: L3('Максимумы / минимумы совпадают в пределах … ATR', 'Hochs / Tiefs gleich innerhalb … ATR', 'Highs / lows equal within … ATR'),
  tw_run: L3('Перед пинцетом минимум … свечей одного цвета подряд (защита от пилы, 0 = выкл)', 'Vor der Pinzette mindestens … gleichfarbige Kerzen (0 = aus)', 'At least … same-colour candles before the tweezer (0 = off)'),
  tw_ext: L3('Пинцет на экстремуме последних … свечей', 'Am Extrem der letzten … Kerzen', 'At the extreme of the last … candles'),
  tw_trend: L3('Только по тренду старшего ТФ (OFF = выкл)', 'Nur mit dem Trend des höheren ZR (OFF = aus)', 'Only with the higher-TF trend (OFF = off)'),
  tw_early: L3('Ранний сигнал: за … с до закрытия второй свечи (0 = только по закрытию)', 'Frühes Signal: … s vor Schluss der 2. Kerze (0 = nur beim Schluss)', 'Early signal: … s before the 2nd candle closes (0 = only at the close)') };
GROUPS.n_tweezer = [
  { title: L3('Общие', 'Allgemein', 'General'), desc: L3('', '', ''), keys: ['expiry', 'tw_tf', 'tw_buy', 'tw_sell', 'tw_early'] },
  { title: L3('Пинцет', 'Pinzette', 'Tweezers'), desc: L3('Свеча 1 по движению, свеча 2 обратного цвета с тем же максимумом (вершина) или минимумом (дно). Сигнал — против свечи 1. Тренд — EMA 9/21 на выбранном ТФ.', 'Kerze 1 mit der Bewegung, Kerze 2 Gegenfarbe mit gleichem Hoch/Tief. Signal gegen Kerze 1.', 'Candle 1 with the move, candle 2 opposite colour with the same high/low. Signal against candle 1.'), keys: ['tw_tol', 'tw_ext', 'tw_run', 'tw_trend'] },
];
HELP.n_tweezer = [{ title: L3('История', 'Historie', 'History'), body: [
  L3('Пинцет M1 на истории OTC (15,8 дня, все пары, ~1400 в день): 49–51 % на экспирации 1–5 мин, ровнее всего 2 мин (50 / 51 %). Это не вероятность успеха, преимущества на истории нет.',
    'Pinzette M1 in der OTC-Historie: 49–51 % bei 1–5 Min. Keine Erfolgswahrscheinlichkeit.', 'Tweezers M1 in OTC history: 49–51 % at 1–5 min. Not a success probability.')] }];
LABELS.n_pin = {
  expiry: L3('Экспирация, с', 'Ablauf, s', 'Expiry, s'), pn_tf: L3('Таймфрейм', 'Zeitrahmen', 'Timeframe'), pn_buy: L3('Сигналы CALL', 'CALL-Signale', 'CALL signals'), pn_sell: L3('Сигналы PUT', 'PUT-Signale', 'PUT signals'),
  pn_imp_n: L3('Импульс: свечей одного цвета подряд, минимум', 'Impuls: Kerzen einer Farbe in Folge, mindestens', 'Impulse: candles of one colour in a row, at least'),
  pn_big_n: L3('Из них больших, минимум', 'Davon große, mindestens', 'Of them big, at least'), pn_big_atr: L3('Большая = тело от … ATR', 'Groß = Körper ab … ATR', 'Big = body from … ATR'),
  pn_min_atr: L3('Каждая свеча импульса не меньше … ATR (0 = выкл)', 'Jede Impulskerze mindestens … ATR (0 = aus)', 'Every impulse candle at least … ATR (0 = off)'),
  pn_stop: L3('Свеча-остановка: тело не больше … × среднего тела больших', 'Stoppkerze: Körper höchstens … × mittlerer großer Körper', 'Stop candle: body at most … × average big body'),
  pn_ema_on: L3('Только по тренду скользящей: цена выше растущей — только CALL, ниже падающей — только PUT', 'Nur mit dem Trend der EMA', 'Only with the EMA trend'),
  pn_ema: L3('Скользящая тренда (EMA), период', 'Trend-EMA, Periode', 'Trend EMA period'),
  pn_tail_on: L3('Требовать хвост у маленькой свечи (выкл = любая маленькая свеча, даже без хвоста)', 'Docht verlangen (aus = jede kleine Kerze)', 'Require a wick (off = any small candle)'),
  pn_early_on: L3('Ранний сигнал (выкл = только после закрытия маленькой свечи)', 'Frühes Signal (aus = nur nach dem Schluss)', 'Early signal (off = only after the close)'),
  pn_tail: L3('Хвост в сторону импульса, % от размера свечи-остановки', 'Docht in Impulsrichtung, % der Stoppkerze', 'Wick towards the impulse, % of the stop candle'),
  pn_early: L3('Ранний сигнал: за … с до закрытия пин-бара (0 = только по закрытию)', 'Frühes Signal: … s vor Schluss der Pinbar (0 = nur beim Schluss)', 'Early signal: … s before the pin bar closes (0 = only at the close)') };
GROUPS.n_pin = [
  { title: L3('Общие', 'Allgemein', 'General'), desc: L3('', '', ''), keys: ['expiry', 'pn_tf', 'pn_buy', 'pn_sell'] },
  { title: L3('Импульс', 'Impuls', 'Impulse'), desc: L3('Серия свечей одного цвета; размеры — от ATR до импульса.', 'Serie einer Farbe; Größen vom ATR vor dem Impuls.', 'A one-colour series; sizes from the ATR before the impulse.'), keys: ['pn_imp_n', 'pn_big_n', 'pn_big_atr', 'pn_min_atr'] },
  { title: L3('Свеча-остановка', 'Stoppkerze', 'Stop candle'), desc: L3('Маленькое тело и хвост в сторону импульса. Сигнал — против импульса.', 'Kleiner Körper und Docht in Impulsrichtung. Signal gegen den Impuls.', 'Small body and a wick towards the impulse. Signal against the impulse.'), keys: ['pn_stop', 'pn_tail_on', 'pn_tail', 'pn_early_on', 'pn_early', 'pn_ema_on', 'pn_ema'] },
];
HELP.n_pin = [{ title: L3('Таблица: результаты на истории', 'Tabelle: Ergebnisse der Historie', 'Table: history results'), body: [
  L3('3 свечи / 3 больших / 0,8 ATR — 53–56 % на 1–2 мин (141–205 в день). Одна большая свеча — ≤ 50 %. Разворот после свечи ≥ 2 ATR — 42–48 %. Каждая ≥ 0,5 ATR — 52–54 % (126 в день). Это не вероятность успеха.',
    '3 Kerzen / 3 große / 0,8 ATR – 53–56 % bei 1–2 Min (141–205 pro Tag). Eine große Kerze – ≤ 50 %. Umkehr nach Kerze ≥ 2 ATR – 42–48 %. Jede ≥ 0,5 ATR – 52–54 % (126 pro Tag). Keine Erfolgswahrscheinlichkeit.',
    '3 candles / 3 big / 0.8 ATR – 53–56 % at 1–2 min (141–205 a day). One big candle – ≤ 50 %. Reversal after a candle ≥ 2 ATR – 42–48 %. Each ≥ 0.5 ATR – 52–54 % (126 a day). Not a success probability.')] }];
LABELS.n_spike5 = {
  sp_early: L('Ранний сигнал: за … с до закрытия минуты (0 = по закрытию)', 'Frühes Signal: … s vor Minutenschluss (0 = beim Schluss)', 'Early signal: … s before the minute closes (0 = at the close)'),
  sp_rev: L('Сигнал 1: против скачка (откат)', 'Signal 1: gegen den Sprung (Rücklauf)', 'Signal 1: against the jump (pullback)'),
  sp_cont: L('Сигнал 2: по скачку после отката', 'Signal 2: mit dem Sprung nach dem Rücklauf', 'Signal 2: with the jump after the pullback'),
  sp_buy: L('Сигналы CALL', 'CALL-Signale', 'CALL signals'), sp_sell: L('Сигналы PUT', 'PUT-Signale', 'PUT signals'),
  sp_m5: L('Пятиминутки (M5) включены', '5-Minuten-Kerzen (M5) an', '5-minute candles (M5) on'),
  sp_atr: L('M5: скачок не меньше … ATR M5', 'M5: Sprung mindestens … ATR M5', 'M5: jump at least … ATR M5'),
  sp_rev_exp: L('M5: сигнал 1, экспирация, с', 'M5: Signal 1, Ablauf, s', 'M5: signal 1 expiry, s'),
  sp_after: L('M5: сигнал 2 через … мин после скачка', 'M5: Signal 2 … Min nach dem Sprung', 'M5: signal 2 … min after the jump'),
  sp_cont_exp: L('M5: сигнал 2, экспирация, с', 'M5: Signal 2, Ablauf, s', 'M5: signal 2 expiry, s'),
  sp_m10: L('Десятиминутки (M10) включены', '10-Minuten-Kerzen (M10) an', '10-minute candles (M10) on'),
  sp_atr10: L('M10: скачок не меньше … ATR M10', 'M10: Sprung mindestens … ATR M10', 'M10: jump at least … ATR M10'),
  sp_rev_exp10: L('M10: сигнал 1, экспирация, с', 'M10: Signal 1, Ablauf, s', 'M10: signal 1 expiry, s'),
  sp_after10: L('M10: сигнал 2 через … мин после скачка', 'M10: Signal 2 … Min nach dem Sprung', 'M10: signal 2 … min after the jump'),
  sp_cont_exp10: L('M10: сигнал 2, экспирация, с', 'M10: Signal 2, Ablauf, s', 'M10: signal 2 expiry, s'),
  sp_m15: L('Пятнадцатиминутки (M15) включены', '15-Minuten-Kerzen (M15) an', '15-minute candles (M15) on'),
  sp_atr15: L('M15: скачок не меньше … ATR M15', 'M15: Sprung mindestens … ATR M15', 'M15: jump at least … ATR M15'),
  sp_rev_exp15: L('M15: сигнал 1, экспирация, с', 'M15: Signal 1, Ablauf, s', 'M15: signal 1 expiry, s'),
  sp_after15: L('M15: сигнал 2 через … мин после скачка', 'M15: Signal 2 … Min nach dem Sprung', 'M15: signal 2 … min after the jump'),
  sp_cont_exp15: L('M15: сигнал 2, экспирация, с', 'M15: Signal 2, Ablauf, s', 'M15: signal 2 expiry, s') };
GROUPS.n_spike5 = [
  { title: L('Общие', 'Allgemein', 'General'), desc: L('Скачок = первая минута свечи M5 / M10 / M15 прошла не меньше заданного ATR этого таймфрейма. Сигнал 1 — сразу против скачка, сигнал 2 — после отката по скачку. Меньше ATR — больше сигналов, но слабее.', 'Sprung = die erste Minute der M5/M10/M15-Kerze lief mindestens … ATR. Signal 1 gegen den Sprung, Signal 2 nach dem Rücklauf mit ihm.', 'Jump = the first minute of the M5/M10/M15 candle moved at least … ATR. Signal 1 against the jump, signal 2 with it after the pullback.'), keys: ['sp_early', 'sp_rev', 'sp_cont', 'sp_buy', 'sp_sell'] },
  { title: L('M5 — пятиминутки', 'M5', 'M5'), desc: L('Для максимального винрейта — под спойлером «Лучшие настройки».', 'Beste Werte unter „Beste Einstellungen“.', 'Best values under "Best settings".'), keys: ['sp_m5', 'sp_atr', 'sp_rev_exp', 'sp_after', 'sp_cont_exp'] },
  { title: L('M10 — десятиминутки', 'M10', 'M10'), desc: L('Начало свечи в :00, :10, :20…', 'Kerzenbeginn :00, :10, :20…', 'Candle starts at :00, :10, :20…'), keys: ['sp_m10', 'sp_atr10', 'sp_rev_exp10', 'sp_after10', 'sp_cont_exp10'] },
  { title: L('M15 — пятнадцатиминутки', 'M15', 'M15'), desc: L('Начало свечи в :00, :15, :30, :45.', 'Kerzenbeginn :00, :15, :30, :45.', 'Candle starts at :00, :15, :30, :45.'), keys: ['sp_m15', 'sp_atr15', 'sp_rev_exp15', 'sp_after15', 'sp_cont_exp15'] },
];
// TESTS entries are lists in this code base (one or more tables per strategy) – the table from the main PC wrapped in [ ].
TESTS.n_spike5 = [{ title: L('Лучшие настройки для каждого таймфрейма (история OTC)', 'Beste Einstellungen je Zeitrahmen (OTC-Historie)', 'Best settings per timeframe (OTC history)'),
  cols: [L('ТФ', 'ZR', 'TF'), L('Скачок, ATR', 'Sprung, ATR', 'Jump, ATR'), L('Сигнал 1: эксп. → винрейт', 'Signal 1: Ablauf → Quote', 'Signal 1: expiry → win'), L('Сигнал 2: через / эксп. → винрейт', 'Signal 2: nach / Ablauf → Quote', 'Signal 2: after / expiry → win'), L('Скачков в день', 'Sprünge/Tag', 'Jumps/day')],
  rows: [
    ['M5', L('0,8 — баланс', '0,8 – Balance', '0.8 – balance'), '2 мин → 58 / 60 %', '2 мин / 2 мин → 61 / 57 %', '~50'],
    ['M5', L('1,0 — максимум', '1,0 – Maximum', '1.0 – maximum'), '2 мин → 73 / 78 %', '2 мин / 2 мин → 64 / 71 %', '~14'],
    ['M10', L('0,6 — баланс', '0,6 – Balance', '0.6 – balance'), '2 мин → 68 / 61 %', '3 мин / 3 мин → 62 / 70 %', '~17'],
    ['M10', L('0,7 — максимум', '0,7 – Maximum', '0.7 – maximum'), '2 мин → 75 / 76 %', '3 мин / 3 мин → 73 / 71 %', '~8'],
    ['M15', L('0,5 — баланс', '0,5 – Balance', '0.5 – balance'), '2 мин → 72 / 77 %', '2 мин / 2 мин → 69 / 71 %', '~17'],
    ['M15', L('0,6 — максимум', '0,6 – Maximum', '0.6 – maximum'), '2 мин → 100 / 93 % (мало случаев)', '2 мин / 2 мин → 75 / 79 %', '~10'],
  ],
  note: L('Две цифры — первая и вторая половина истории (12,6 дня, 52 пары OTC), вход на закрытии минуты. Ниже порога «баланс» винрейт быстро падает к 50 %: M5 0,6 — 52–53 %, M10 0,4 — 51–53 %, M15 0,4 — 50–65 %. Экспирация 5 мин хуже 2–3 мин везде. Начала свечей M5/M10/M15 совпадают в :00 — сигнал один, по старшему ТФ. Ранний сигнал на истории не проверен. Это не вероятность успеха.', 'Zwei Zahlen = erste/zweite Hälfte der Historie. Unter „Balance“ fällt die Quote schnell auf 50 %. 5 Min Ablauf überall schlechter. Frühes Signal nicht geprüft.', 'Two numbers = first/second half of the history. Below "balance" the rate falls quickly to 50 %. 5-min expiry worse everywhere. Early signal not backtested.') }];
HELP.n_spike5 = [{ title: L('Описание', 'Beschreibung', 'Description'), body: [
  L('На OTC резкий скачок в первую минуту свечи M5/M10/M15 (в «круглые» минуты) обычно откатывается в следующие 2–3 минуты, потом движение продолжается в сторону скачка. Такой же скачок в другие минуты эффекта не даёт. Данных 12,6 дня — проверяйте на демо; брокер может изменить поведение котировок.',
    'Auf OTC wird ein starker Sprung in der ersten Minute einer M5/M10/M15-Kerze meist in 2–3 Minuten zurückgenommen, dann läuft es in Sprungrichtung weiter. 12,6 Tage Daten – Demo zuerst.',
    'On OTC a sharp jump in the first minute of an M5/M10/M15 candle is usually pulled back in 2–3 minutes, then the move resumes. 12.6 days of data – demo first.')] }];
GROUPS.n_emastart = [
  { title: L('Режим сигнала', 'Signalart', 'Signal mode'), desc: L('«Начало движения» — сигнал, когда наклон скользящей только что дорос до порога. «Отскок» — по наклону ждём отката к быстрой EMA. «Тренд» — сигнал, пока наклон держится (раз в 30 мин).', '„Bewegungsbeginn“ – Signal, wenn die Neigung gerade die Schwelle erreicht. „Abprall“ – mit der Neigung auf den Rücklauf zur schnellen EMA warten. „Trend“ – Signal, solange die Neigung hält (alle 30 Min).', '"Move start" – signal when the slope just reached the threshold. "Bounce" – with the slope, wait for a pullback to the fast EMA. "Trend" – signal while the slope holds (every 30 min).'), keys: ['es_mode', 'expiry', 'es_buy', 'es_sell'] },
  { title: L('Скользящая и наклон', 'Durchschnitt und Neigung', 'Moving average and slope'), desc: L('Наклон = на сколько линия сдвинулась за … свечей, в % от средней свечи (ATR).', 'Neigung = wie weit sich die Linie in … Kerzen bewegt hat, in % einer mittleren Kerze (ATR).', 'Slope = how far the line moved in … candles, in % of an average candle (ATR).'), keys: ['es_tf', 'es_ma', 'es_period', 'es_bars', 'es_slope', 'es_side', 'es_fresh'] },
  { title: L('ADX — сила', 'ADX – Stärke', 'ADX – strength'), desc: L('Ниже порога — рынок без силы, сигналов нет. DI по направлению.', 'Unter der Schwelle = Markt ohne Kraft. DI in Richtung.', 'Below the threshold = no strength. DI with the direction.'), keys: ['es_adx', 'es_adx_period'] },
  { title: L('Отскок и тренд', 'Abprall und Trend', 'Bounce and trend'), desc: L('Для режимов «Отскок» и «Тренд».', 'Für die Modi „Abprall“ und „Trend“.', 'For the "Bounce" and "Trend" modes.'), keys: ['es_fast', 'es_pull', 'es_ext', 'es_confirm'] },
];
HELP.n_emastart = [{ title: L('Описание стратегии', 'Strategiebeschreibung', 'Strategy description'), body: [
  L('Как работает: берётся скользящая (по умолчанию EMA 50 на M5) и её наклон за последние 5 свечей в % от средней свечи. В режиме «Начало движения» сигнал приходит на той свече, где наклон впервые дорос до порога (по умолчанию 20 %) — линия перестала быть плоской и пошла. Цена должна быть по ту же сторону линии. «Отскок» и «Тренд» — логика «Тренд M5 + S15» с этим наклоном как фильтром.', 'So funktioniert es: ein Durchschnitt (Standard EMA 50 auf M5) und seine Neigung über die letzten 5 Kerzen in % einer mittleren Kerze. Im Modus „Bewegungsbeginn“ kommt das Signal auf der Kerze, auf der die Neigung zuerst die Schwelle (Standard 20 %) erreicht – die Linie ist nicht mehr flach. Der Preis muss auf derselben Seite liegen. „Abprall“ und „Trend“ – die Logik von „M5-Trend + S15“ mit dieser Neigung als Filter.', 'How it works: a moving average (default EMA 50 on M5) and its slope over the last 5 candles in % of an average candle. In "Move start" mode the signal comes on the candle where the slope first reaches the threshold (default 20 %) – the line stops being flat. Price must be on the same side. "Bounce" and "Trend" – the "M5 trend + S15" logic with this slope as a filter.'),
  L('Новая стратегия — на истории не проверена, сначала демо.', 'Neue Strategie – nicht historisch getestet, zuerst Demo.', 'New strategy – not backtested, demo first.'),
] }];

LABELS.n_levelstoch = { ...(LABELS.n_levelstoch || {}),
  ls_stoch_k: L('Stochastic: период %K', 'Stochastic: Periode %K', 'Stochastic %K period'), ls_stoch_slow: L('Stochastic: замедление', 'Stochastic: Glättung', 'Stochastic slowing'),
  ls_stoch_d: L('Stochastic: период %D', 'Stochastic: Periode %D', 'Stochastic %D period'), ls_atr_period: L('ATR: период', 'ATR: Periode', 'ATR period'),
  ls_flat_on: L('Не торговать во флэте', 'Nicht im Seitwärtsmarkt handeln', 'No trading in a flat market'), ls_flat_period: L('ADX: период', 'ADX: Periode', 'ADX period'), ls_flat_tf: L('ADX: таймфрейм', 'ADX: Zeitrahmen', 'ADX timeframe'),
  ls_flat_adx: L('ADX M5 не ниже (иначе флэт)', 'ADX M5 mindestens (sonst seitwärts)', 'ADX M5 at least (else flat)') };
// Pin bar + Stochastic: settings by indicator and a description of the signal indicators (user 14.11.2026).
GROUPS.n_levelstoch = [
  { title: L('Stochastic — осциллятор', 'Stochastic – Oszillator', 'Stochastic – oscillator'), desc: L('Разворот линии Stochastic из зоны перепроданности / перекупленности.', 'Wende der Stochastic-Linie aus der Extremzone.', 'Stochastic line turning out of the extreme zone.'), keys: ['ls_stoch_k', 'ls_stoch_slow', 'ls_stoch_d', 'ls_stoch_zone'] },
  { title: L('Пин-бар и ATR', 'Pinbar und ATR', 'Pin bar and ATR'), desc: L('Таймфрейм пин-бара, размер свечей в ATR.', 'Zeitrahmen des Pinbars, Kerzengröße in ATR.', 'Pin bar timeframe, candle size in ATR.'), keys: ['ls_tf', 'ls_atr_period', 'ls_big_atr'] },
  { title: L('Только у уровня (по желанию)', 'Nur am Level (optional)', 'Only at a level (optional)'), desc: L('Сигнал только если пин-бар появился у поддержки или сопротивления, а не посреди графика. Уровень — место, где цена уже разворачивалась несколько раз. Сигналов станет намного меньше.', 'Signal nur, wenn die Pinbar an einer Unterstützung oder einem Widerstand entsteht. Viel weniger Signale.', 'Signal only when the pin bar forms at a support or resistance. Far fewer signals.'), keys: ['ls_level', 'ls_level_tf', 'ls_touches', 'ls_zone_atr', 'ls_saw'] },
  { title: L('Подтверждение M5 (по желанию)', 'M5-Bestätigung (optional)', 'M5 confirmation (optional)'), desc: L('Сигнал только если текущая 5-минутная свеча уже идёт в сторону сигнала и ещё маленькая — начало движения.', 'Signal nur, wenn die laufende 5-Minuten-Kerze schon in Signalrichtung läuft und noch klein ist.', 'Signal only if the current 5-minute candle already goes the signal way and is still small.'), keys: ['ls_m5_on', 'ls_m5_body'] },
  { title: L('Время и рынок', 'Zeit und Markt', 'Time and market'), desc: L('Часы торговли (UTC) и пропуск OTC.', 'Handelszeiten (UTC) und OTC auslassen.', 'Trading hours (UTC) and skip OTC.'), keys: ['ls_hour_from', 'ls_hour_to', 'ls_no_otc'] },
  { title: L('Флэт — рынок без силы (ADX M5)', 'Seitwärts – Markt ohne Kraft (ADX M5)', 'Flat – market without strength (ADX M5)'), desc: L('Если ADX на M5 ниже порога, рынок топчется на месте — сигналов нет.', 'ADX auf M5 unter der Schwelle = Markt tritt auf der Stelle, keine Signale.', 'ADX on M5 below the threshold = market standing still, no signals.'), keys: ['ls_flat_on', 'ls_flat_tf', 'ls_flat_period', 'ls_flat_adx'] },
];
HELP.n_levelstoch = [{ title: L('Описание стратегии', 'Strategiebeschreibung', 'Strategy description'), body: [
  L('Как работает: на закрытой свече выбранного таймфрейма (по умолчанию M5) ищет пин-бар — длинная тень не меньше двух тел и половины свечи, — пришедший с другой стороны, без больших свечей перед ним. Сигнал, когда Stochastic в крайней зоне разворачивается в сторону пин-бара. По желанию — только от уровня M15.', 'So funktioniert es: auf der geschlossenen Kerze des gewählten Zeitrahmens (Standard M5) ein Pinbar – langer Docht mindestens zwei Körper und die halbe Kerze –, von der Gegenseite kommend, ohne große Kerzen davor. Signal, wenn der Stochastic in der Extremzone in Pinbar-Richtung dreht. Optional nur an einem M15-Level.', 'How it works: on the closed candle of the chosen timeframe (default M5) a pin bar – long wick at least two bodies and half the candle – coming from the other side, with no big candles before it. Signal when the Stochastic in the extreme zone turns the pin bar way. Optionally only at an M15 level.'),
  L('Индикаторы сигнала: Stochastic (%K, замедление, %D, зона), ATR (большие свечи, ширина зоны уровня), свинги M15 (уровень, по желанию), часы UTC. Скользящие и MACD не используются.', 'Indikatoren des Signals: Stochastic (%K, Glättung, %D, Zone), ATR (große Kerzen, Level-Zone), M15-Swings (Level, optional), UTC-Stunden. Keine gleitenden Durchschnitte, kein MACD.', 'Signal indicators: Stochastic (%K, slowing, %D, zone), ATR (big candles, level zone), M15 swings (level, optional), UTC hours. No moving averages, no MACD.'),
] }];
// Trend M5 + S15 (bounce from EMA 20), 14.11.2026 (user: settings like the others, no contradicting switches): one mode select,
// groups by indicator, every key once. tr_cross/tr_turn/tr_nopull/tr_mode_adx no longer shown (replaced by tr_mode / tr_adx).
GROUPS.n_trend15 = [
  { title: L('Режим сигнала', 'Signalart', 'Signal mode'), desc: L('Выбирается один режим — правила разных режимов больше не включаются одновременно. Основной — отскок от быстрой EMA по тренду.', 'Es gilt genau ein Modus – Regeln verschiedener Modi laufen nicht mehr gleichzeitig. Hauptmodus: Abprall von der schnellen EMA im Trend.', 'Exactly one mode applies – rules of different modes no longer run together. Main mode: bounce off the fast EMA in the trend.'), keys: ['tr_mode', 'expiry', 'tr_buy', 'tr_sell'] },
  { title: L('Скользящие — тренд и отскок', 'Gleitende Durchschnitte – Trend und Abprall', 'Moving averages – trend and bounce'), desc: L('Медленная линия на таймфрейме тренда задаёт направление, к быстрой линии на графике входа цена откатывает.', 'Die langsame Linie auf dem Trend-Zeitrahmen gibt die Richtung, zur schnellen Linie im Einstiegschart läuft der Preis zurück.', 'The slow line on the trend timeframe sets the direction; price pulls back to the fast line on the entry chart.'), keys: ['tr_tf', 'tr_ma', 'tr_m5_ema', 'tr_ema', 'tr_slope_pct'] },
  { title: L('ADX — сила тренда', 'ADX – Trendstärke', 'ADX – trend strength'), desc: L('ADX на таймфрейме тренда ниже порога — рынок без силы, сигналов нет (во всех режимах). DI должна смотреть по тренду.', 'ADX auf dem Trend-Zeitrahmen unter der Schwelle = Markt ohne Kraft, keine Signale (alle Modi). DI muss in Trendrichtung zeigen.', 'ADX on the trend timeframe below the threshold = no strength, no signals (all modes). DI must point with the trend.'), keys: ['tr_adx', 'tr_adx_period'] },
  { title: L('Отскок — откат и вход', 'Abprall – Rücklauf und Einstieg', 'Bounce – pullback and entry'), desc: L('Для режима «Отскок»: откат к быстрой EMA за последние … свечей, вход не дальше … ATR от линии.', 'Für den Modus „Abprall“: Rücklauf zur schnellen EMA in den letzten … Kerzen, Einstieg höchstens … ATR von der Linie.', 'For the "Bounce" mode: pullback to the fast EMA within the last … candles, entry at most … ATR from the line.'), keys: ['tr_pull', 'tr_ext'] },
  { title: L('Ровный тренд и флэт', 'Sauberer Trend und Seitwärts', 'Clean trend and flat'), desc: L('Убирают хаос: закрытия по тренду, лестница, пила вокруг быстрой линии, свежесть. 0 = выкл. Уровни строгости 1–4 вверху ставят часть этих значений.', 'Entfernen Chaos: Schlüsse auf der Trendseite, Treppe, Säge um die schnelle Linie, Frische. 0 = aus. Die Stufen 1–4 oben setzen einen Teil davon.', 'Remove chaos: closes on the trend side, staircase, saw around the fast line, freshness. 0 = off. Levels 1–4 above set part of these.'), keys: ['tr_side', 'tr_steps', 'tr_saw', 'tr_fresh'] },
  { title: L('Подтверждение (поворот / только тренд)', 'Bestätigung (Wende / nur Trend)', 'Confirmation (turn / trend only)'), desc: L('Закрытие за быстрой EMA, EMA идёт по тренду, не две свечи против.', 'Schluss jenseits der schnellen EMA, EMA in Trendrichtung, nicht zwei Gegenkerzen.', 'Close beyond the fast EMA, EMA moving with the trend, not two counter candles.'), keys: ['tr_confirm'] },
  { title: L('Пересечение (режим «Пересечение»)', 'Kreuzung (Modus „Kreuzung“)', 'Cross ("Cross" mode)'), desc: L('Где искать пересечение и фильтры против флэта.', 'Wo die Kreuzung gesucht wird und Filter gegen Seitwärts.', 'Where to look for the cross and filters against flat.'), keys: ['tr_cross_tf', 'tr_cross_vol', 'tr_cross_flat'] },
];
HELP.n_trend15 = [{ title: L('Описание стратегии', 'Strategiebeschreibung', 'Strategy description'), body: [
  L('Как работает (режим «Отскок»): тренд берётся со старшего таймфрейма (по умолчанию M5) — медленная EMA 50 растёт/падает 3 свечи, цена по её сторону, ADX не ниже порога, DI по тренду. На графике входа (S15) цена откатила к быстрой EMA 20, была свеча против тренда, и первая свеча по тренду закрылась за EMA и за прошлой свечой. Это и есть отскок от скользящей.', 'So funktioniert es (Modus „Abprall“): der Trend kommt vom höheren Zeitrahmen (Standard M5) – langsame EMA 50 steigt/fällt 3 Kerzen, Preis auf ihrer Seite, ADX über der Schwelle, DI in Trendrichtung. Im Einstiegschart (S15) lief der Preis zur schnellen EMA 20 zurück, es gab eine Gegenkerze, und die erste Trendkerze schloss jenseits der EMA und der Vorkerze – der Abprall vom Durchschnitt.', 'How it works ("Bounce" mode): the trend comes from the higher timeframe (default M5) – slow EMA 50 rising/falling for 3 candles, price on its side, ADX above the threshold, DI with the trend. On the entry chart (S15) price pulled back to the fast EMA 20, there was a counter candle, and the first trend candle closed beyond the EMA and the previous candle – the bounce off the average.'),
  L('Индикаторы сигнала: EMA/SMA (медленная — тренд, быстрая — отскок), ADX и DI (сила и направление), ATR (как далеко вход от линии). Все фильтры работают в одну сторону — по тренду; противоречащих правил нет. Stochastic, RSI и MACD не используются. Секундной истории нет — на истории не проверено, только на демо.', 'Indikatoren des Signals: EMA/SMA (langsam = Trend, schnell = Abprall), ADX und DI (Stärke und Richtung), ATR (Abstand des Einstiegs zur Linie). Alle Filter zeigen in dieselbe Richtung – mit dem Trend; keine widersprüchlichen Regeln. Kein Stochastic, RSI, MACD. Keine Sekunden-Historie – nicht historisch getestet, nur Demo.', 'Signal indicators: EMA/SMA (slow = trend, fast = bounce), ADX and DI (strength and direction), ATR (entry distance from the line). All filters point the same way – with the trend; no contradicting rules. No Stochastic, RSI or MACD. No second history – not backtested, demo only.'),
] }];
// Pin bar + Stochastic + market weather: same settings plus three filters, each in its own group (user 14.11.2026).
LABELS.n_lsweather = { ...LABELS.n_levelstoch,
  lw_trend_on: L('Только против движения (EMA)', 'Nur gegen die Bewegung (EMA)', 'Only against the move (EMA)'), lw_ema: L('EMA: период', 'EMA: Periode', 'EMA period'),
  lw_slope_min: L('Мин. наклон EMA (ATR за 10 свечей)', 'Min. EMA-Neigung (ATR über 10 Kerzen)', 'Min EMA slope (ATR over 10 candles)'),
  lw_slope_pct: L('Мин. наклон EMA, % от ATR за 10 свечей (0 = выкл)', 'Min. EMA-Neigung, % eines ATR über 10 Kerzen (0 = aus)', 'Min EMA slope, % of an ATR over 10 candles (0 = off)'),
  lw_adx_on: L('Фильтр ADX M5', 'ADX-M5-Filter', 'ADX M5 filter'), lw_adx_period: L('ADX: период', 'ADX: Periode', 'ADX period'), lw_adx_tf: L('ADX: таймфрейм', 'ADX: Zeitrahmen', 'ADX timeframe'), lw_adx_min: L('ADX M5 не ниже', 'ADX M5 mindestens', 'ADX M5 at least'),
  lw_atr_on: L('Фильтр всплеска ATR', 'ATR-Spitzenfilter', 'ATR spike filter'), lw_atr_period: L('ATR фильтра: период', 'Filter-ATR: Periode', 'Filter ATR period'),
  lw_atr_max: L('ATR / средний ATR не выше', 'ATR / mittlerer ATR höchstens', 'ATR / average ATR at most') };
GROUPS.n_lsweather = [...GROUPS.n_levelstoch.filter(g => !g.keys.includes('ls_flat_on')), // its flat filter is "Weather 2"
  { title: L('Погода 1: EMA — против движения', 'Wetter 1: EMA – gegen die Bewegung', 'Weather 1: EMA – against the move'), desc: L('Сигнал только против наклона EMA (разворот после движения). По тренду — пропуск.', 'Signal nur gegen die EMA-Neigung (Umkehr nach einer Bewegung).', 'Signal only against the EMA slope (reversal after a move).'), keys: ['lw_trend_on', 'lw_ema', 'lw_slope_min', 'lw_slope_pct'] },
  { title: L('Погода 2: ADX M5 — рынок живой', 'Wetter 2: ADX M5 – Markt lebt', 'Weather 2: ADX M5 – market alive'), desc: L('При ADX на M5 ниже порога рынок вялый — пропуск.', 'ADX auf M5 unter der Schwelle = träger Markt, auslassen.', 'ADX on M5 below the threshold = dull market, skip.'), keys: ['lw_adx_on', 'lw_adx_tf', 'lw_adx_period', 'lw_adx_min'] },
  { title: L('Погода 3: ATR — без скачков', 'Wetter 3: ATR – ohne Sprünge', 'Weather 3: ATR – no spikes'), desc: L('ATR сейчас / средний за 100 свечей. Выше порога — всплеск, пропуск.', 'ATR jetzt / Mittel über 100 Kerzen. Darüber = Spitze, auslassen.', 'ATR now / average over 100 candles. Above = spike, skip.'), keys: ['lw_atr_on', 'lw_atr_period', 'lw_atr_max'] },
];
HELP.n_lsweather = [{ title: L('Описание стратегии', 'Strategiebeschreibung', 'Strategy description'), body: [
  L('Копия «Пин-бар 1 + Stochastic» с тремя фильтрами «погоды рынка»: 1) сделка только против движения (наклон EMA 50), 2) ADX на M5 не ниже 23 — рынок живой, 3) ATR не выше среднего — без резких скачков. Каждый фильтр выключается отдельно, чтобы сравнить.', 'Kopie von „Pinbar 1 + Stochastic“ mit drei Marktwetter-Filtern: 1) nur gegen die Bewegung (EMA-50-Neigung), 2) ADX M5 mindestens 23, 3) ATR nicht über dem Mittel. Jeder Filter einzeln abschaltbar.', 'Copy of "Pin bar 1 + Stochastic" with three market weather filters: 1) only against the move (EMA 50 slope), 2) ADX M5 at least 23, 3) ATR not above average. Each filter can be switched off.'),
  L('Проверка 14.11.2026 на 18 OTC-парах (около 9500 минут): все сигналы 53 %, с тремя фильтрами 67 % за 4 мин и 64 % за 5 мин (94 сделки, обе половины данных одинаково). Данных мало — сначала демо.', 'Test 14.11.2026 auf 18 OTC-Paaren (etwa 9500 Minuten): alle Signale 53 %, mit drei Filtern 67 % bei 4 Min, 64 % bei 5 Min (94 Trades, beide Hälften gleich). Wenig Daten – zuerst Demo.', 'Test 14.11.2026 on 18 OTC pairs (about 9500 minutes): all signals 53 %, with the three filters 67 % at 4 min, 64 % at 5 min (94 trades, both halves alike). Little data – demo first.'),
] }];
// Recommendation tables (user 14.11.2026: "a table to look at any time"): per pin-bar timeframe the best expiry and ADX
// threshold, ADX on the same timeframe. History 14.11.2026: 18 OTC pairs, about 9500 M1 candles, all hours; chosen by
// the lower 95 % bound with at least 20 trades. Settings: pin-bar timeframe, ADX timeframe = the same, ADX threshold.
{
  const cols = [L('ТФ', 'ZR', 'TF'), L('Экспирация', 'Ablauf', 'Expiry'), L('ADX (на этом ТФ)', 'ADX (auf diesem ZR)', 'ADX (this TF)'), L('Винрейт', 'Trefferquote', 'Win rate'), L('Сделок', 'Trades', 'Trades')];
  const off = L('выкл', 'aus', 'off'), m = n => L(n + ' мин', n + ' Min', n + ' min'), few = L('мало данных', 'zu wenig Daten', 'too little data');
  const rec = (rows, note) => ({ title: L('Таблица: таймфрейм → экспирация → ADX', 'Tabelle: Zeitrahmen → Ablauf → ADX', 'Table: timeframe → expiry → ADX'), cols, rows, note });
  HELP.n_levelstoch.unshift(rec([
    ['M1', m(4), '≥ 28', '60 %', '57'],
    ['M2', m(4), '≥ 28', '76 %', '33'],
    ['M2', m(2), '≥ 30', '58 %', '33'],
    ['M3', m(5), '≥ 28', '65 %', '23'],
    ['M4', m(5), off, '60 %', '52'],
    ['M5', m(5), '≥ 25', '68 %', '22'],
  ], L('История 14.11.2026: 18 OTC-пар, около 9500 минутных свечей. Ставьте «ADX: таймфрейм» = таймфрейму пин-бара. M2: при ADX ≥ 35 — 92 % за 4 мин и 67 % за 2 мин, но всего 24 сделки. Окупаемость при выплате 80 % — 55,6 %. Сделок мало, цифры ориентировочные.', 'Historie 14.11.2026: 18 OTC-Paare, etwa 9500 M1-Kerzen. „ADX: Zeitrahmen“ = Zeitrahmen des Pinbars. M2: ADX ≥ 35 — 92 % bei 4 Min, 67 % bei 2 Min, nur 24 Trades. Break-even bei 80 % Auszahlung 55,6 %. Wenige Trades, Richtwerte.', 'History 14.11.2026: 18 OTC pairs, about 9500 M1 candles. Set "ADX timeframe" = pin-bar timeframe. M2: ADX ≥ 35 gives 92 % at 4 min, 67 % at 2 min, only 24 trades. Break-even at 80 % payout 55.6 %. Few trades, rough values.')));
  HELP.n_lsweather.unshift(rec([
    ['M1', m(4), '≥ 23', '62 %', '29'],
    ['M2', m(4), off, '73 %', '30'],
    ['M2', m(2), off, '60 %', '30'],
    ['M3', m(4) , off, '64 %', '22'],
    ['M4', m(5), off, '74 %', '23'],
    ['M5', m(5), few, '—', '17'],
  ], L('История 14.11.2026, фильтры EMA и ATR включены. «выкл» — блок «Погода 2: ADX» можно выключить: EMA и ATR уже отсекают слабый рынок, ADX сверху сделок почти не добавляет к выигрышу. Сделок мало, цифры ориентировочные.', 'Historie 14.11.2026, EMA- und ATR-Filter an. „aus“ — „Wetter 2: ADX“ kann aus: EMA und ATR filtern schon den schwachen Markt. Wenige Trades, Richtwerte.', 'History 14.11.2026, EMA and ATR filters on. "off" — "Weather 2: ADX" can be off: EMA and ATR already filter the weak market. Few trades, rough values.')));
  // Move start: EMA slope (user 15.11.2026): per MA timeframe the best slope threshold and expiry ("Move start" mode).
  HELP.n_emastart.unshift({ title: L('Таблица: таймфрейм → наклон → экспирация', 'Tabelle: Zeitrahmen → Neigung → Ablauf', 'Table: timeframe → slope → expiry'),
    cols: [L('ТФ скользящей', 'ZR Durchschnitt', 'MA TF'), L('Наклон', 'Neigung', 'Slope'), L('Экспирация', 'Ablauf', 'Expiry'), L('Винрейт', 'Trefferquote', 'Win rate'), L('Сделок', 'Trades', 'Trades')],
    rows: [
      ['M1', L('любой (0)', 'jede (0)', 'any (0)'), m(1), '51 %', '4118'],
      ['M2', '30 %', m(1), '51 %', '1732'],
      ['M2', '30 %', m(5), '51 %', '≈1800'],
      ['M3', '40 %', m(2), '53 %', '957'],
      ['M3', '20 %', m(2), '51 %', '≈1300'],
      ['M5', '10 %', m(1), '52 %', '851'],
    ],
    note: L('История 15.11.2026: 12 пар, около 20 000 минутных свечей на пару, режим «Начало движения», вход на M1, один сигнал на свечу скользящей. Перебраны наклоны 0–80 % и экспирации 1–5 мин. Ни один вариант не дал устойчивого перевеса: всё в пределах 45–53 %, а окупаемость при выплате 80 % — 55,6 %. Большой наклон (60–80 %) хуже — движение уже прошло. Таблица — ориентир, торговать только на демо.', 'Historie 15.11.2026: 12 Paare, etwa 20 000 M1-Kerzen je Paar, Modus „Bewegungsbeginn“, Einstieg M1, ein Signal je Durchschnittskerze. Neigungen 0–80 %, Ablauf 1–5 Min. Kein Wert mit stabilem Vorteil: alles 45–53 %, Break-even bei 80 % Auszahlung 55,6 %. Große Neigung (60–80 %) schlechter – die Bewegung ist schon gelaufen. Nur Richtwert, nur Demo.', 'History 15.11.2026: 12 pairs, about 20,000 M1 candles each, "Move start" mode, M1 entry, one signal per MA candle. Slopes 0–80 %, expiry 1–5 min. No setting showed a stable edge: all 45–53 %, break-even at 80 % payout is 55.6 %. A big slope (60–80 %) is worse – the move has already run. Rough guide only, demo only.') });
}
for (const s of LAB.CATALOG.filter(s => s.impl)) {
  DEFAULTS[s.id] = { expiry: LAB.EXPIRY_SEC[s.impl], ...LAB.PARAMS[s.impl] };
  S[s.id] = LAB.STRAT[s.id];
  LABELS[s.id] = LAB.PARAM_LABELS;
  const h = LAB.helpFor(s); if (h) HELP[s.id] = h;
  GROUPS[s.id] = LAB.groupsFor(DEFAULTS[s.id]);
  OWN_LOGIC.push(s.id);
}
module.exports = { whyHour, whyAdd, evaluate, NAMES, DEFAULTS, META, PRESETS, GROUPS, TESTS, HELP, LABELS, OWN_LOGIC, paramsFor, liveMode, setClockOffset, serverNow, list: Object.keys(META) };
