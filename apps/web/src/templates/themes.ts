// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright (C) 2026 AWS ALRAMMAHI
/**
 * Templates by theme: one plan builder, and for each theme its cut length,
 * transitions, movement, effect, sounds, and a title and an ending with words
 * and a text style in each language.
 */
import type { SceneName } from "@/preview-art/scenes";
import type { Bilingual, ProjectTemplate, TemplateClip, TemplateGroup, TemplateOptions, TemplatePlan } from "./definitions";

interface Theme {
	id: string;
	group: TemplateGroup;
	name: string;
	hint: string;
	seconds: number;
	transitions: string[];
	loops: string[];
	fx?: { type: string; amount: number };
	title: Bilingual;
	ending: Bilingual;
	/** How the title and the ending come in, if not with a pop and a fade. */
	textIn?: [title: string, ending: string];
	/** Sound at the start, and on every cut (optional). */
	open?: string;
	cut?: string;
	scenes: SceneName[];
	keywords?: string[];
}

/** Style and words in English, then in Arabic. */
const say = (enPreset: string, en: string, arPreset: string, ar: string): Bilingual => ({
	en: { preset: enPreset, text: en },
	ar: { preset: arPreset, text: ar },
});

const THEMES: Theme[] = [
	// Everyday and social
	{ id: "vlog", group: "social", name: "Daily vlog", hint: "Clean cuts with captions", seconds: 2.2, transitions: ["dissolve", "push-left", "cover-up"], loops: ["loop-zoom-slow", "loop-pan"], title: say("gen-caption-montserrat", "A day in my life", "x-ar-label-alexandria", "يوم من حياتي"), ending: say("caption-classic", "Thanks for watching", "ar-caption", "شكراً للمشاهدة"), cut: "swipe", scenes: ["room", "table", "city", "portrait"] },
	{ id: "gaming", group: "social", name: "Gaming clip", hint: "Glitches, neon and game sounds", seconds: 1.6, transitions: ["glitch", "tiles-random-6", "x-jitter-3"], loops: ["loop-shake"], fx: { type: "scanlines", amount: 0.25 }, title: say("gaming", "GG EZ", "ar-neon-green", "فوز ساحق"), ending: say("gen-neon-orbitron-0", "FOLLOW FOR MORE", "ar-neon", "تابع للمزيد"), open: "chip-game-start", cut: "laser-2", scenes: ["city", "stage", "pitch"] },
	{ id: "tutorial", group: "social", name: "How-to steps", hint: "Clear step captions and soft cuts", seconds: 3, transitions: ["push-left", "cover-left", "dissolve"], loops: ["loop-zoom-slow"], title: say("gen-label-montserrat", "Step by step", "x-ar-label-ibm-plex-sans-arabic", "خطوة بخطوة"), ending: say("caption-highlight", "Now you try!", "ar-caption", "جرّبها الآن"), cut: "notify-1-bell", scenes: ["table", "room", "garden"] },
	{ id: "podcast", group: "social", name: "Podcast clip", hint: "Steady framing, captions and soft cuts", seconds: 4, transitions: ["dissolve", "x-cross-zoom"], loops: ["loop-zoom-slow"], title: say("caption-white-box", "EPISODE 1", "ar-box", "الحلقة الأولى"), ending: say("caption-highlight", "Full episode on our channel", "ar-caption", "الحلقة كاملة على قناتنا"), scenes: ["portrait", "room", "city"] },
	{ id: "comedy", group: "social", name: "Funny moments", hint: "Zooms, boings and silly sounds", seconds: 1.6, transitions: ["x-jelly", "zoom-punch", "x-bounce-in-down"], loops: ["loop-jelly", "loop-wobble"], title: say("comic-burst", "LOL", "ar-fun", "هههههه"), ending: say("comic-burst", "THE END", "gen-ar-marhey-bold", "النهاية"), open: "boing", cut: "pop-6", scenes: ["balloons", "portrait", "room"] },
	{ id: "retro", group: "social", name: "Retro VHS", hint: "Tape look, glitches and neon type", seconds: 1.8, transitions: ["glitch", "x-strips-h-40", "x-jitter-1"], loops: ["loop-shake"], fx: { type: "vhs", amount: 0.6 }, title: say("retro-80s", "REWIND", "ar-sunset", "أيام زمان"), ending: say("gen-neon-monoton-1", "PLAY AGAIN", "ar-neon", "شغّل مرة أخرى"), open: "glitch-3", cut: "glitch-1", scenes: ["dunes", "city", "sea"] },
	{ id: "pets", group: "social", name: "Cute pets", hint: "Bouncy cuts, hearts and fun sounds", seconds: 1.8, transitions: ["shape-cloud", "x-back-slide-left", "circle"], loops: ["loop-jelly", "loop-bounce"], fx: { type: "hearts", amount: 0.35 }, title: say("bubble", "Meet my buddy", "ar-fun", "هذا صديقي"), ending: say("comic-burst", "SO CUTE!", "gen-ar-marhey-bold", "لطيف جداً!"), cut: "pop-5", scenes: ["garden", "room", "balloons"] },

	// Occasions and family
	{ id: "wedding", group: "occasions", name: "Wedding", hint: "Slow dissolves, soft glow, elegant text", seconds: 3.6, transitions: ["dissolve", "blur-dissolve", "x-soft-iris-centre"], loops: ["loop-zoom-slow"], fx: { type: "dreamy", amount: 0.3 }, title: say("gen-gold-great-vibes", "Forever", "ar-gold-3d", "زواج مبارك"), ending: say("gen-elegant-playfair-display", "Thank you for sharing our day", "ar-gold", "بارك الله لكما"), open: "pad-67", scenes: ["garden", "portrait", "sea"], keywords: ["زفاف", "عرس", "زواج"] },
	{ id: "birthday", group: "occasions", name: "Birthday party", hint: "Colourful pops, confetti and a big title", seconds: 2, transitions: ["shape-burst", "zoom-punch", "circle"], loops: ["loop-pulse"], fx: { type: "confetti", amount: 0.4 }, title: say("comic-burst", "HAPPY BIRTHDAY!", "ar-fun", "عيد ميلاد سعيد"), ending: say("bubble", "Make a wish!", "ar-sunset", "كل عام وأنت بخير"), open: "fanfare-ta-da", cut: "pop-3", scenes: ["balloons", "table", "portrait"] },
	{ id: "ramadan", group: "occasions", name: "Ramadan Kareem", hint: "Gold letters and soft light", seconds: 3, transitions: ["dissolve", "shape-star-8", "soft-wipe-down"], loops: ["loop-zoom-slow"], fx: { type: "glow", amount: 0.25 }, title: say("gen-gold-cinzel", "Ramadan Kareem", "ar-gold-3d", "رمضان كريم"), ending: say("gen-elegant-cinzel", "Blessed days to you all", "ar-gold", "كل عام وأنتم بخير"), open: "arp-sparkle-bell", scenes: ["city", "dunes", "table"], keywords: ["رمضان"] },
	{ id: "eid", group: "occasions", name: "Eid greetings", hint: "Festive colours and a gold greeting", seconds: 2.6, transitions: ["shape-burst", "dissolve", "circle"], loops: ["loop-pulse", "loop-zoom-slow"], fx: { type: "sparkles", amount: 0.35 }, title: say("gen-gold-cinzel", "Eid Mubarak", "ar-gold-3d", "عيد مبارك"), ending: say("gen-elegant-cinzel", "From our family to yours", "ar-title", "عساكم من عواده"), open: "fanfare-victory", scenes: ["dunes", "balloons", "garden"], keywords: ["عيد", "تهنئة"] },
	{ id: "graduation", group: "occasions", name: "Graduation", hint: "Proud title and a fanfare", seconds: 2.6, transitions: ["dissolve", "zoom-in", "shape-burst"], loops: ["loop-zoom-slow"], fx: { type: "confetti", amount: 0.3 }, title: say("gen-gold-cinzel", "WE DID IT!", "ar-gold-3d", "ألف مبروك"), ending: say("gen-elegant-cinzel", "Congratulations", "ar-title", "تخرّجنا!"), open: "fanfare-victory", scenes: ["portrait", "balloons", "hills"], keywords: ["تخرج"] },
	{ id: "baby", group: "occasions", name: "Baby's first year", hint: "Pastel soft looks and gentle sparkles", seconds: 3, transitions: ["x-soft-iris-centre", "dissolve", "x-shape-squircle"], loops: ["loop-float"], fx: { type: "sparkles", amount: 0.3 }, title: say("bubble", "Hello world!", "ar-fun", "أهلاً بالصغير"), ending: say("handwritten", "Growing every day", "x-ar-playpen-sans-arabic-clean", "يكبر كل يوم"), open: "arp-up-glass", scenes: ["balloons", "garden", "room"] },
	{ id: "love", group: "occasions", name: "Love story", hint: "Hearts, rose light and slow fades", seconds: 3.2, transitions: ["heart", "blur-dissolve", "x-dip-cream"], loops: ["loop-zoom-slow"], fx: { type: "x-leak-rose", amount: 0.45 }, title: say("gen-gold-great-vibes", "You & Me", "ar-gold", "أنا وأنت"), ending: say("gen-elegant-great-vibes", "Forever yours", "ar-classic", "لك إلى الأبد"), open: "pad-64", scenes: ["garden", "sea", "portrait"] },
	{ id: "memories", group: "occasions", name: "Memories", hint: "Vintage film look and slow fades", seconds: 3.2, transitions: ["dissolve", "dip-black", "blur-dissolve"], loops: ["loop-zoom-slow"], fx: { type: "eight-mm", amount: 0.6 }, title: say("handwritten", "Good times", "x-ar-playpen-sans-arabic-clean", "أيام حلوة"), ending: say("handwritten", "To be continued…", "x-ar-playpen-sans-arabic-clean", "وللحكاية بقية…"), scenes: ["hills", "sea", "room"] },
	{ id: "kids", group: "occasions", name: "Kids party", hint: "Bright colours, bubbles and fun sounds", seconds: 1.8, transitions: ["x-bubbles-14", "x-pop-in", "x-dots-grid-6"], loops: ["loop-bounce", "loop-jelly"], fx: { type: "bubbles", amount: 0.4 }, title: say("bubble", "PARTY TIME", "ar-fun", "وقت اللعب"), ending: say("comic-burst", "YAY!", "gen-ar-marhey-bold", "ياااي!"), open: "fanfare-ta-da", cut: "pop-7", scenes: ["balloons", "garden", "table"] },
	{ id: "school", group: "occasions", name: "Back to school", hint: "Playful pops and notebook colours", seconds: 2, transitions: ["x-pop-in", "x-grid-pop-6", "circle"], loops: ["loop-bounce"], title: say("marker", "BACK TO SCHOOL", "gen-ar-marhey-bold", "العودة إلى المدرسة"), ending: say("gen-label-comfortaa", "Have a great year!", "ar-fun", "عام دراسي سعيد"), open: "notify-3-marimba", cut: "pop-4", scenes: ["balloons", "room", "portrait"] },
	{ id: "national", group: "occasions", name: "National day", hint: "Proud titles, colour and a fanfare", seconds: 2.4, transitions: ["x-dip-green", "dissolve", "x-shape-star-6"], loops: ["loop-zoom-slow"], fx: { type: "confetti", amount: 0.35 }, title: say("gen-gold-cinzel", "NATIONAL DAY", "ar-gold-3d", "اليوم الوطني"), ending: say("gen-elegant-cinzel", "Proud of our home", "ar-title", "دام عزك يا وطن"), open: "fanfare-victory", scenes: ["city", "dunes", "hills"], keywords: ["وطني"] },

	// Travel and cinema
	{ id: "travel", group: "travel", name: "Travel diary", hint: "Sunny looks, slides and a place title", seconds: 2.6, transitions: ["push-left", "whip-pan", "zoom-in"], loops: ["loop-pan", "loop-zoom-slow"], fx: { type: "light-leak", amount: 0.35 }, title: say("gen-outline-bebas-neue", "ADVENTURE", "ar-sunset", "رحلتي"), ending: say("elegant", "See you on the next trip", "ar-title", "إلى اللقاء في الرحلة القادمة"), open: "whoosh-medium-airy-lr", cut: "whoosh-fast-airy-lr", scenes: ["hills", "sea", "city", "dunes"] },
	{ id: "cinematic", group: "travel", name: "Cinematic", hint: "Letterbox, slow dissolves and big type", seconds: 3.4, transitions: ["dip-black", "blur-dissolve", "x-soft-iris-centre"], loops: ["loop-zoom-slow", "loop-pan"], fx: { type: "x-bars-276", amount: 1 }, title: say("cinematic", "THE JOURNEY", "gen-ar-aref-ruqaa-clean", "الرحلة"), ending: say("gen-elegant-cinzel", "THE END", "gen-ar-aref-ruqaa-clean", "النهاية"), open: "riser-4s-dark", scenes: ["dunes", "forest", "hills"] },
	{ id: "beach", group: "travel", name: "Beach day", hint: "Bright colour, waves and quick slides", seconds: 2, transitions: ["x-wave-left", "x-wave-right", "push-up"], loops: ["loop-pan", "loop-float"], fx: { type: "x-sweep-gold", amount: 0.5 }, title: say("sunset-gradient", "SUMMER VIBES", "ar-sunset", "أجواء الصيف"), ending: say("gen-label-fredoka", "See you at the beach", "ar-caption", "نلتقي على الشاطئ"), open: "waves-1", scenes: ["sea", "dunes", "balloons"] },
	{ id: "winter", group: "travel", name: "Winter", hint: "Cool tones, snow and soft dissolves", seconds: 2.8, transitions: ["dissolve", "x-flash-white", "blur-dissolve"], loops: ["loop-zoom-slow"], fx: { type: "snow", amount: 0.5 }, title: say("ice", "WINTER", "gen-ar-aref-ruqaa-clean", "أجواء الشتاء"), ending: say("gen-elegant-cinzel", "Stay warm", "ar-classic", "ابقوا دافئين"), open: "wind-910", scenes: ["forest", "hills", "room"] },
	{ id: "nature", group: "travel", name: "Nature", hint: "Calm dissolves and wide slow moves", seconds: 3.6, transitions: ["dissolve", "soft-wipe-right", "blur-dissolve"], loops: ["loop-pan", "loop-zoom-slow"], title: say("gen-elegant-lora", "Wild & Free", "ar-classic", "جمال الطبيعة"), ending: say("gen-elegant-lora", "Protect what you love", "ar-classic", "حافظ على ما تحب"), open: "bird-1", scenes: ["forest", "garden", "hills"] },
	{ id: "documentary", group: "travel", name: "Documentary", hint: "Calm cuts, place labels and grain", seconds: 3.2, transitions: ["dissolve", "dip-black", "x-cross-zoom"], loops: ["loop-pan", "loop-zoom-slow"], fx: { type: "x-grain-fine", amount: 0.6 }, title: say("gen-label-oswald", "CHAPTER ONE", "ar-classic", "الفصل الأول"), ending: say("gen-caption-oswald", "To be continued", "ar-classic", "يُتبع"), open: "pad-72", scenes: ["city", "forest", "dunes"] },
	{ id: "calm", group: "travel", name: "Calm & mindful", hint: "Long dissolves and soft colour", seconds: 4, transitions: ["dissolve", "blur-dissolve"], loops: ["loop-zoom-slow", "loop-float"], fx: { type: "dreamy", amount: 0.25 }, title: say("gen-elegant-lora", "Breathe", "ar-classic", "تنفّس"), ending: say("gen-elegant-lora", "Be here now", "ar-classic", "عش لحظتك"), open: "pad-60", scenes: ["sea", "garden", "forest"] },
	{ id: "halloween", group: "travel", name: "Spooky night", hint: "Dark grade, flicker and creepy type", seconds: 1.8, transitions: ["flash-black", "x-jitter-3", "x-torn-down"], loops: ["loop-shake"], fx: { type: "flicker", amount: 0.4 }, title: say("spooky", "BOO!", "gen-ar-blaka-clean", "ليلة مرعبة"), ending: say("spooky", "SWEET DREAMS", "gen-ar-blaka-clean", "أحلاماً سعيدة"), open: "thunder-1", cut: "hit-5", scenes: ["forest", "city", "room"] },

	// Business and food
	{ id: "product", group: "business", name: "Product showcase", hint: "Clean zooms, punchy text and sale tag", seconds: 1.8, transitions: ["zoom-punch", "shape-spin-square", "push-up"], loops: ["loop-pulse"], title: say("yellow-punch", "NEW ARRIVAL", "gen-ar-lalezar-bold", "وصل حديثاً"), ending: say("gen-sticker-titan-one", "ORDER NOW", "gen-ar-cairo-bold", "اطلب الآن"), open: "riser-1s-bright", cut: "click-2", scenes: ["table", "room", "garden"] },
	{ id: "sale", group: "business", name: "Big sale", hint: "Punchy zooms, price tags and hits", seconds: 1.3, transitions: ["zoom-punch", "x-checker-6", "x-flash-yellow"], loops: ["loop-pulse"], title: say("yellow-punch", "SALE -50%", "gen-ar-lalezar-bold", "خصم ٥٠٪"), ending: say("gen-sticker-titan-one", "SHOP NOW", "gen-ar-cairo-bold", "تسوّق الآن"), open: "cash", cut: "hit-1", scenes: ["balloons", "table", "city"], keywords: ["تخفيضات", "عروض", "خصم"] },
	{ id: "food", group: "business", name: "Food & recipe", hint: "Warm look, tidy cuts, step captions", seconds: 2.4, transitions: ["push-up", "dissolve", "cover-left"], loops: ["loop-zoom-slow"], fx: { type: "vignette", amount: 0.3 }, title: say("gen-label-poppins", "Today's recipe", "gen-ar-el-messiri-bold", "وصفة اليوم"), ending: say("caption-box", "Enjoy your meal!", "ar-caption", "بالهناء والشفاء"), cut: "pop-1", scenes: ["table", "garden", "room"] },
	{ id: "coffee", group: "business", name: "Coffee shop", hint: "Warm grade, soft slides and a cosy title", seconds: 2.6, transitions: ["x-push-down-left", "dissolve", "soft-wipe-right"], loops: ["loop-zoom-slow"], fx: { type: "x-leak-warm", amount: 0.4 }, title: say("gen-elegant-dm-serif-display", "Fresh brew", "gen-ar-el-messiri-bold", "قهوة طازجة"), ending: say("gen-label-poppins", "Open every day", "ar-caption", "نستقبلكم كل يوم"), cut: "pop-2", scenes: ["table", "room", "city"], keywords: ["قهوة", "مقهى"] },
	{ id: "fashion", group: "business", name: "Fashion lookbook", hint: "Flashes, grain and bold type", seconds: 1.5, transitions: ["light-flash", "flash-black", "stretch-v"], loops: ["loop-zoom-slow"], fx: { type: "film-grain", amount: 0.3 }, title: say("gen-elegant-cinzel", "NEW COLLECTION", "gen-ar-reem-kufi-bold", "تشكيلة جديدة"), ending: say("cinematic", "SHOP NOW", "gen-ar-alexandria-bold", "تسوّق الآن"), cut: "shutter-1", scenes: ["portrait", "city", "garden"], keywords: ["أزياء", "موضة"] },
	{ id: "property", group: "business", name: "Property tour", hint: "Slow glides, clean labels", seconds: 3.2, transitions: ["soft-wipe-left", "dissolve", "uncover-right"], loops: ["loop-pan"], title: say("gen-label-inter", "For sale", "x-ar-label-markazi-text", "للبيع"), ending: say("gen-label-oswald", "Book a viewing", "ar-caption", "احجز زيارتك"), scenes: ["room", "city", "garden"], keywords: ["عقار", "منزل", "شقة"] },
	{ id: "real-estate-luxury", group: "business", name: "Luxury home", hint: "Gold labels and slow elegant glides", seconds: 3.4, transitions: ["x-soft-iris-centre", "soft-wipe-left", "dissolve"], loops: ["loop-pan"], title: say("gen-gold-cinzel", "LUXURY LIVING", "ar-gold", "حياة فاخرة"), ending: say("gen-gold-playfair-display", "Private viewing available", "ar-gold", "للمعاينة تواصل معنا"), scenes: ["room", "sea", "city"], keywords: ["عقار", "فيلا"] },
	{ id: "car", group: "business", name: "Car showcase", hint: "Speed zooms, bold type and engine-like hits", seconds: 1.4, transitions: ["x-zoom-blur-left", "x-zoom-blur-right", "whip-pan"], loops: ["loop-zoom-slow"], fx: { type: "x-fringe-light", amount: 0.6 }, title: say("gen-outline-russo-one", "NEW RIDE", "gen-ar-lalezar-bold", "سيارة جديدة"), ending: say("gen-sticker-anton", "BOOK A TEST DRIVE", "gen-ar-changa-bold", "احجز تجربة قيادة"), open: "riser-2s-dark", cut: "hit-2", scenes: ["dunes", "city", "hills"] },
	{ id: "tech", group: "business", name: "Tech review", hint: "Clean cuts, glitch accents and labels", seconds: 2.2, transitions: ["x-strips-v-20", "glitch", "push-left"], loops: ["loop-zoom-slow"], fx: { type: "x-edges-cyan", amount: 0.15 }, title: say("gen-neon-orbitron-0", "UNBOXED", "ar-neon", "فتح الصندوق"), ending: say("gen-label-inter", "Worth it?", "x-ar-label-alexandria", "هل يستحق؟"), open: "teleport-1", cut: "blip-3", scenes: ["city", "room", "table"] },
	{ id: "news", group: "business", name: "News report", hint: "Labels, wipes and stings", seconds: 3, transitions: ["wipe-left", "push-left", "dissolve"], loops: ["loop-zoom-slow"], title: say("gen-label-oswald", "BREAKING", "x-ar-label-rubik", "عاجل"), ending: say("caption-white-box", "Stay tuned", "ar-box", "تابعونا"), open: "riser-1s-dark", cut: "whoosh-quick-dark-lr", scenes: ["city", "portrait", "pitch"], keywords: ["أخبار"] },

	// Sport and music
	{ id: "sports", group: "energy", name: "Sports highlights", hint: "Fast cuts, impacts and shake", seconds: 1.2, transitions: ["whip-pan", "glitch", "zoom-blur"], loops: ["loop-zoom-slow"], fx: { type: "directional-blur", amount: 0.15 }, title: say("gen-outline-anton", "GAME DAY", "gen-ar-lalezar-bold", "يوم المباراة"), ending: say("gen-sticker-anton", "WHAT A GAME", "gen-ar-changa-bold", "يا لها من مباراة"), open: "hit-3", cut: "hit-7", scenes: ["pitch", "stage", "portrait"], keywords: ["كرة", "مباراة"] },
	{ id: "fitness", group: "energy", name: "Workout", hint: "Fast cuts, beats and bold words", seconds: 1.1, transitions: ["whip-pan", "zoom-punch", "flash-black"], loops: ["loop-shake"], title: say("gen-outline-bungee", "NO EXCUSES", "gen-ar-lalezar-bold", "لا للأعذار"), ending: say("gen-outline-russo-one", "TRAIN HARD", "gen-ar-changa-bold", "تمرّن بقوة"), open: "beat-128-four-floor", cut: "kick-3", scenes: ["pitch", "portrait", "city"], keywords: ["تمرين", "جيم"] },
	{ id: "motivation", group: "energy", name: "Motivation", hint: "Big words, slow push and drama", seconds: 2.6, transitions: ["dip-black", "x-cross-zoom", "x-burn-white"], loops: ["loop-zoom-slow"], fx: { type: "x-duo-black-red", amount: 0.35 }, title: say("gen-outline-bebas-neue", "NEVER GIVE UP", "ar-title", "لا تستسلم"), ending: say("cinematic", "START TODAY", "ar-title", "ابدأ اليوم"), open: "riser-3s-dark", scenes: ["hills", "pitch", "portrait"] },
	{ id: "music-video", group: "energy", name: "Music video", hint: "Beat pulse, colour cycles and flashes", seconds: 1, transitions: ["x-flash-pink", "x-spin-zoom-in", "zoom-punch"], loops: ["loop-pulse"], fx: { type: "x-cycle-slow", amount: 0.4 }, title: say("gen-neon-pacifico-0", "New single", "ar-neon", "أغنية جديدة"), ending: say("neon-pink", "Out now", "ar-neon-green", "متوفرة الآن"), open: "beat-95-four-floor", scenes: ["stage", "city", "portrait"] },
	{ id: "concert", group: "energy", name: "Concert", hint: "Strobes, colour lights and beat cuts", seconds: 1.2, transitions: ["x-flash-purple", "x-flash-blue", "zoom-punch"], loops: ["loop-pulse"], fx: { type: "x-pulse-120", amount: 0.7 }, title: say("gen-neon-audiowide-0", "LIVE", "ar-neon", "مباشر"), ending: say("neon-blue", "ENCORE", "ar-neon-green", "مرة أخرى!"), open: "beat-128-basic", cut: "kick-2", scenes: ["stage", "portrait", "city"] },
	{ id: "party", group: "energy", name: "Party night", hint: "Neon, disco lights and strobes", seconds: 1.3, transitions: ["light-flash", "dip-purple", "spin-90"], loops: ["loop-pulse"], fx: { type: "disco", amount: 0.4 }, title: say("gen-neon-monoton-0", "PARTY", "ar-neon", "حفلة"), ending: say("neon-pink", "SEE YOU NEXT TIME", "ar-neon-green", "نراكم قريباً"), open: "beat-128-four-floor", scenes: ["stage", "balloons", "city"] },

	// In space
	{ id: "cube", group: "social", name: "Photo cube", hint: "Your pictures on the sides of a turning cube", seconds: 2.2, transitions: ["space-cube-left", "space-cube-up", "space-cube-right", "space-cube-down"], loops: ["loop-zoom-slow"], title: say("gen-outline-bebas-neue", "ALL SIDES", "gen-ar-lalezar-bold", "من كل الجهات"), ending: say("gen-label-montserrat", "Which side is yours?", "ar-caption", "أي وجه تختار؟"), textIn: ["in-3d-flip", "in-3d-flip-up"], open: "riser-1s-bright", cut: "whoosh-fast-airy-lr", scenes: ["city", "sea", "garden", "portrait"], keywords: ["3d", "مكعب"] },
	{ id: "gallery", group: "travel", name: "Gallery walk", hint: "Walks from wall to wall past your pictures", seconds: 3, transitions: ["space-room-left", "space-room-left", "space-room-right"], loops: ["loop-zoom-slow", "loop-pan"], title: say("gen-elegant-playfair-display", "The exhibition", "gen-ar-aref-ruqaa-clean", "المعرض"), ending: say("gen-elegant-cinzel", "Come back soon", "ar-classic", "في انتظار زيارتكم"), textIn: ["in-3d-side", "in-fade"], open: "pad-64", scenes: ["portrait", "hills", "sea", "room"], keywords: ["3d", "معرض", "فن"] },
	{ id: "flip-cards", group: "occasions", name: "Flip cards", hint: "Each picture turns over to the next", seconds: 2, transitions: ["space-card-left", "space-card-up", "space-card-right"], loops: ["loop-pulse"], title: say("bubble", "Guess who?", "ar-fun", "خمّن من؟"), ending: say("handwritten", "It was us all along", "x-ar-playpen-sans-arabic-clean", "كنّا نحن طوال الوقت"), textIn: ["in-3d-spin", "in-3d-flip"], cut: "click-2", scenes: ["balloons", "portrait", "garden"], keywords: ["3d", "بطاقات"] },
	{ id: "album", group: "occasions", name: "Album shelf", hint: "Pictures slide by like records on a shelf", seconds: 2.4, transitions: ["space-shelf-left"], loops: ["loop-zoom-slow"], title: say("gen-label-poppins", "Our album", "gen-ar-reem-kufi-bold", "ألبومنا"), ending: say("handwritten", "More pages to come", "x-ar-playpen-sans-arabic-clean", "وما زالت الصفحات تكتب"), textIn: ["in-3d-side", "in-rise"], open: "arp-up-glass", cut: "swipe", scenes: ["room", "sea", "hills", "portrait"], keywords: ["3d", "ألبوم"] },
	{ id: "hyperspace", group: "energy", name: "Fly through", hint: "Flies out of one picture and into the next", seconds: 1.6, transitions: ["space-fly-through", "space-fly-through", "space-fly-back"], loops: ["loop-zoom-slow"], fx: { type: "x-fringe-light", amount: 0.5 }, title: say("gen-neon-orbitron-0", "LET'S GO", "ar-neon", "هيا بنا"), ending: say("gen-outline-russo-one", "FASTER NEXT TIME", "gen-ar-changa-bold", "أسرع في المرة القادمة"), textIn: ["in-3d-fly", "in-3d-land"], open: "riser-2s-dark", cut: "whoosh-quick-dark-lr", scenes: ["city", "dunes", "stage"], keywords: ["3d", "سرعة"] },
	{ id: "spin-show", group: "energy", name: "Spin show", hint: "Spins and tumbles on every cut", seconds: 1.5, transitions: ["space-spin", "space-tumble", "space-door-left"], loops: ["loop-pulse"], title: say("gen-outline-bungee", "SHOWTIME", "gen-ar-lalezar-bold", "حان وقت العرض"), ending: say("gen-sticker-anton", "TAKE A BOW", "gen-ar-changa-bold", "تصفيق حار"), textIn: ["in-3d-spin", "in-3d-tumble"], open: "beat-128-four-floor", cut: "hit-2", scenes: ["stage", "balloons", "city"], keywords: ["3d", "عرض"] },
];

function plan(theme: Theme, count: number, { canvas, arabic }: TemplateOptions): TemplatePlan {
	const n = Math.max(3, Math.min(20, count));
	const clips: TemplateClip[] = Array.from({ length: n }, (_, i) => ({
		media: i,
		seconds: theme.seconds,
		transition: i > 0 ? { type: theme.transitions[(i - 1) % theme.transitions.length], duration: Math.min(0.8, theme.seconds * 0.35) } : undefined,
		motion: { loop: { type: theme.loops[i % theme.loops.length], speed: 1 } },
		...(theme.fx ? { fx: [{ ...theme.fx, enabled: true }] } : {}),
	}));
	const total = n * theme.seconds;
	const titleLength = Math.min(2.6, total * 0.4);
	const endLength = Math.min(2.4, total * 0.35);
	const title = arabic ? theme.title.ar : theme.title.en;
	const ending = arabic ? theme.ending.ar : theme.ending.en;
	// A title in the middle of a tall frame would sit on people's faces.
	const ratio = canvas.width / canvas.height;
	const y = ratio < 0.9 ? 0.3 : ratio < 1.2 ? 0.35 : 0.5;
	return {
		canvas,
		clips,
		texts: [
			{ preset: title.preset, content: title.text, start: 0.2, seconds: titleLength, y, motion: { in: theme.textIn ? { type: theme.textIn[0], duration: 0.8 } : { type: "in-pop", duration: 0.45 }, out: { type: "out-fade", duration: 0.4 } } },
			{ preset: ending.preset, content: ending.text, start: total - endLength, seconds: endLength, y: 0.5, motion: { in: { type: theme.textIn?.[1] ?? "in-fade", duration: 0.6 } } },
		],
		sounds: [
			...(theme.open ? [{ id: theme.open, start: 0 }] : []),
			...(theme.cut ? Array.from({ length: n - 1 }, (_, i) => ({ id: theme.cut as string, start: Math.max(0, (i + 1) * theme.seconds - 0.25) })) : []),
		],
	};
}

export const THEME_TEMPLATES: ProjectTemplate[] = THEMES.map((theme) => ({
	id: `theme-${theme.id}`,
	name: theme.name,
	hint: theme.hint,
	group: theme.group,
	min: 3,
	max: 20,
	scenes: theme.scenes,
	keywords: [...(theme.keywords ?? []), theme.title.ar.text, theme.title.en.text],
	build: (count, options) => plan(theme, count, options),
}));
