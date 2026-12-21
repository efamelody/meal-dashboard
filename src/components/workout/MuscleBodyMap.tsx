import {
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUPS,
} from "../../lib/workoutMuscles"
import type { MuscleGroup } from "../../lib/workoutMuscles"

type BodyView = "front" | "back"

interface MusclePathDef {
  group: MuscleGroup
  d: string
  mirror?: boolean
}

const FRONT_MUSCLES: MusclePathDef[] = [
  {
    group: "shoulders",
    d: "M56 77 C49 77 45 82 44 89 C43 96 47 100 53 99 C60 98 65 93 65 86 C65 81 61 77 56 77 Z",
    mirror: true,
  },
  {
    group: "chest",
    d: "M67 94 C73 90 82 91 86 96 L86 112 C82 119 74 120 69 115 C66 110 65 101 67 94 Z",
    mirror: true,
  },
  {
    group: "arms",
    d: "M49 90 C44 98 42 108 40 118 L35 148 C34 157 38 162 43 162 C48 162 51 157 52 150 L58 120 C60 111 58 100 55 94 Z",
    mirror: true,
  },
  {
    group: "core",
    d: "M72 119 C78 115 86 115 90 119 L90 180 C84 185 78 185 72 180 Z",
  },
  {
    group: "core",
    d: "M63 123 C67 120 71 121 72 127 L72 178 C68 183 64 179 62 173 L60 140 Z",
    mirror: true,
  },
  {
    group: "quads",
    d: "M63 218 C59 234 59 252 62 269 L67 291 C72 297 79 294 81 286 L84 247 L82 218 Z",
    mirror: true,
  },
  {
    group: "calves",
    d: "M65 300 C62 313 62 329 65 341 C68 348 75 347 77 340 L79 311 L77 300 Z",
    mirror: true,
  },
]

const BACK_MUSCLES: MusclePathDef[] = [
  {
    group: "shoulders",
    d: "M56 77 C49 77 45 82 44 89 C43 96 47 100 53 99 C60 98 65 93 65 86 C65 81 61 77 56 77 Z",
    mirror: true,
  },
  {
    group: "upper_back",
    d: "M64 82 C71 78 81 79 87 84 L88 145 C82 153 73 151 67 143 L60 118 Z",
    mirror: true,
  },
  {
    group: "lower_back",
    d: "M76 144 C82 140 98 140 104 144 L106 180 C100 187 80 187 74 180 Z",
  },
  {
    group: "glutes",
    d: "M64 188 C58 195 59 207 66 215 C72 222 81 220 84 212 L86 191 Z",
    mirror: true,
  },
  {
    group: "arms",
    d: "M49 90 C44 98 42 108 40 118 L35 148 C34 157 38 162 43 162 C48 162 51 157 52 150 L58 120 C60 111 58 100 55 94 Z",
    mirror: true,
  },
  {
    group: "hamstrings",
    d: "M63 218 C59 235 59 253 62 271 L67 292 C73 298 80 292 81 284 L84 247 L82 218 Z",
    mirror: true,
  },
  {
    group: "calves",
    d: "M65 300 C62 313 62 329 65 341 C68 348 75 347 77 340 L79 311 L77 300 Z",
    mirror: true,
  },
]

function BodyBase() {
  return (
    <g
      fill="#fbf8f1"
      stroke="#ddd7c9"
      strokeWidth="1.1"
      strokeLinejoin="round"
    >
      <ellipse cx="90" cy="35" rx="16.5" ry="20" />
      <path d="M82 52 C82 57 79 61 75 64 L105 64 C101 61 98 57 98 52 Z" />
      <path d="M64 72 C56 74 50 81 48 90 L54 136 C55 145 59 151 66 153 L68 166 C68 176 64 185 60 196 L57 212 C57 219 62 223 70 223 L110 223 C118 223 123 219 123 212 L120 196 C116 185 112 176 112 166 L114 153 C121 151 125 145 126 136 L132 90 C130 81 124 74 116 72 C107 69 101 63 98 55 L82 55 C79 63 73 69 64 72 Z" />
      <path d="M52 77 C43 82 40 91 38 103 L31 148 C29 157 32 166 39 169 C46 171 51 166 52 158 L58 120 L64 98 C66 88 61 78 52 77 Z" />
      <path
        d="M52 77 C43 82 40 91 38 103 L31 148 C29 157 32 166 39 169 C46 171 51 166 52 158 L58 120 L64 98 C66 88 61 78 52 77 Z"
        transform="translate(180 0) scale(-1 1)"
      />
      <path d="M59 207 C55 225 55 243 58 261 L63 287 C65 299 63 319 60 337 C59 345 63 352 70 352 C77 352 81 347 80 339 C78 322 80 306 84 292 L89 248 L91 219 L60 219 Z" />
      <path
        d="M59 207 C55 225 55 243 58 261 L63 287 C65 299 63 319 60 337 C59 345 63 352 70 352 C77 352 81 347 80 339 C78 322 80 306 84 292 L89 248 L91 219 L60 219 Z"
        transform="translate(180 0) scale(-1 1)"
      />
      <ellipse cx="69" cy="351" rx="15" ry="6" />
      <ellipse cx="111" cy="351" rx="15" ry="6" />
      <ellipse cx="38" cy="168" rx="7" ry="9" />
      <ellipse cx="142" cy="168" rx="7" ry="9" />
    </g>
  )
}

function MuscleShape({
  def,
  intensity,
}: {
  def: MusclePathDef
  intensity: Partial<Record<MuscleGroup, number>>
}) {
  const value = intensity[def.group] ?? 0
  const active = value > 0
  const shape = () => (
    <path
      d={def.d}
      stroke="#ffffff"
      strokeOpacity={active ? 0.45 : 0.22}
      strokeWidth="0.8"
      strokeLinejoin="round"
      style={{
        fill: active ? "var(--primary)" : "#e7dfd0",
        opacity: active ? 0.35 + value * 0.6 : 0.62,
      }}
    />
  )
  return def.mirror ? (
    <g>
      {shape()}
      <g transform="translate(180 0) scale(-1 1)">{shape()}</g>
    </g>
  ) : (
    shape()
  )
}

function BodyFigure({
  view,
  intensity,
}: {
  view: BodyView
  intensity: Partial<Record<MuscleGroup, number>>
}) {
  const paths = view === "front" ? FRONT_MUSCLES : BACK_MUSCLES
  const viewGroups = new Set(paths.map((path) => path.group))
  const activeLabels = MUSCLE_GROUPS.filter(
    (group) => viewGroups.has(group) && (intensity[group] ?? 0) > 0,
  ).map((group) => MUSCLE_GROUP_LABELS[group])
  const label = view === "front" ? "Front" : "Back"

  return (
    <figure className="flex flex-col items-center gap-1">
      <svg
        viewBox="0 0 180 360"
        role="img"
        aria-label={`${label} body map${
          activeLabels.length > 0
            ? `: ${activeLabels.join(", ")} highlighted`
            : ": no muscles highlighted"
        }`}
        className="h-[200px] w-auto sm:h-[222px]"
      >
        <BodyBase />
        {paths.map((def, index) => (
          <MuscleShape
            key={`${def.group}-${index}`}
            def={def}
            intensity={intensity}
          />
        ))}
      </svg>
      <figcaption className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </figcaption>
    </figure>
  )
}

export default function MuscleBodyMap({
  intensity,
}: {
  intensity: Partial<Record<MuscleGroup, number>>
}) {
  return (
    <div
      role="group"
      aria-label="Front and back muscle map"
      className="flex items-end justify-center gap-2.5 sm:gap-3"
    >
      <BodyFigure view="front" intensity={intensity} />
      <BodyFigure view="back" intensity={intensity} />
    </div>
  )
}
