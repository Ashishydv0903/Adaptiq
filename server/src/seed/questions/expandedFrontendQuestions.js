/**
 * @file Expanded Frontend Question Bank (50 items)
 * Balances difficulty (24 easy, 20 medium, 2 hard, 4 expert) and spans
 * IRT b uniformly across [-2.5, 2.5] with a in [0.8, 2.0].
 */

const buildMcq = ({ title, prompt, slug, level, a, b, options, idealAnswer, concepts }) => ({
  title,
  prompt,
  track: 'frontend',
  roundType: 'mcq',
  difficultyLevel: level,
  irtParams: { a, b, c: 0.25 },
  skillSlug: slug,
  options,
  idealAnswer,
  keyConcepts: concepts,
  rubricWeights: { technicalAccuracy: 0.5, conceptualDepth: 0.3, communication: 0.2, codeEfficiency: 0.0, problemSolving: 0.0 }
});

const buildTech = ({ title, prompt, slug, level, a, b, roundType = 'technical', idealAnswer, concepts }) => ({
  title,
  prompt,
  track: 'frontend',
  roundType,
  difficultyLevel: level,
  irtParams: { a, b, c: 0.0 },
  skillSlug: slug,
  idealAnswer,
  keyConcepts: concepts,
  rubricWeights: { technicalAccuracy: 0.4, conceptualDepth: 0.3, communication: 0.2, codeEfficiency: 0.05, problemSolving: 0.05 }
});

export const expandedFrontendQuestions = [
  // EASY (24 items covering b in [-2.5, -0.6])
  buildMcq({
    title: 'Semantic HTML Landmark Elements Purpose',
    prompt: 'Which HTML5 element best represents the primary, unique content region of a web document?',
    slug: 'html-semantics-a11y',
    level: 'easy',
    a: 1.6,
    b: -2.5,
    options: [
      { text: '<main>', isCorrect: true, explanation: '<main> identifies the dominant content of the document body for assistive technologies.' },
      { text: '<div class="container">', isCorrect: false, explanation: '<div> carries no semantic landmark role.' },
      { text: '<section>', isCorrect: false, explanation: '<section> is a generic thematic grouping, not the single main landmark.' },
      { text: '<span>', isCorrect: false, explanation: '<span> is a non-semantic inline container.' }
    ],
    idealAnswer: 'The <main> element denotes the dominant unique content of the page and exposes a main landmark for screen reader navigation.',
    concepts: ['HTML5 Landmarks', 'Accessibility', 'Screen Readers']
  }),
  buildMcq({
    title: 'Accessible Form Labels Association',
    prompt: 'How should a <label> element be programmatically associated with an <input id="email"> element?',
    slug: 'html-semantics-a11y',
    level: 'easy',
    a: 1.7,
    b: -2.4,
    options: [
      { text: 'Set the label for attribute (htmlFor in JSX) equal to "email"', isCorrect: true, explanation: 'Matching for/id links click focus and accessible naming.' },
      { text: 'Use matching class names on both elements', isCorrect: false, explanation: 'CSS classes do not bind accessibility semantics.' },
      { text: 'Add a placeholder attribute to the label', isCorrect: false, explanation: 'Placeholders do not create accessible form bindings.' },
      { text: 'Use a data-label attribute only', isCorrect: false, explanation: 'Custom data attributes are ignored by screen readers.' }
    ],
    idealAnswer: 'Bind <label for="email"> (htmlFor in React) to <input id="email"> or wrap the input inside the label element so focus and screen reader announcements work reliably.',
    concepts: ['Form Accessibility', 'htmlFor', 'WCAG Labels']
  }),
  buildMcq({
    title: 'Flexbox Main Axis vs Cross Axis Alignment',
    prompt: 'With flex-direction: row, which CSS property centers items along the horizontal main axis?',
    slug: 'css-flexbox-grid',
    level: 'easy',
    a: 1.7,
    b: -2.3,
    options: [
      { text: 'justify-content: center', isCorrect: true, explanation: 'justify-content always aligns items along the main axis.' },
      { text: 'align-items: center', isCorrect: false, explanation: 'align-items aligns along the cross axis (vertical when flex-direction is row).' },
      { text: 'place-self: stretch', isCorrect: false, explanation: 'place-self targets individual items.' },
      { text: 'flex-wrap: wrap', isCorrect: false, explanation: 'flex-wrap controls multi-line wrapping.' }
    ],
    idealAnswer: 'justify-content aligns flex items along the main axis (horizontal in row direction), while align-items aligns along the cross axis.',
    concepts: ['CSS Flexbox', 'Main Axis', 'justify-content']
  }),
  buildTech({
    title: 'CSS Box Model Content, Padding, Border, and Margin',
    prompt: 'Explain the difference between content-box and border-box in CSS box-sizing.',
    slug: 'css-flexbox-grid',
    level: 'easy',
    a: 1.7,
    b: -2.2,
    idealAnswer: 'With content-box (default), width/height apply only to the inner content area, so padding and border add to total element size. With border-box, width/height include content, padding, and border, making responsive grid sizing predictable.',
    concepts: ['Box Model', 'box-sizing', 'border-box']
  }),
  buildMcq({
    title: 'Responsive Viewport Meta Tag Configuration',
    prompt: 'Why is <meta name="viewport" content="width=device-width, initial-scale=1.0"> essential for mobile-responsive sites?',
    slug: 'responsive-design-tailwind',
    level: 'easy',
    a: 1.6,
    b: -2.1,
    options: [
      { text: 'It instructs mobile browsers to match CSS pixels to device screen width instead of zooming out a 980px desktop layout', isCorrect: true, explanation: 'Without it, mobile browsers emulate a wide desktop viewport and shrink media queries.' },
      { text: 'It enables WebGL hardware acceleration on phones', isCorrect: false, explanation: 'Viewport meta does not control WebGL.' },
      { text: 'It forces dark mode across iOS Safari', isCorrect: false, explanation: 'Dark mode is controlled via color-scheme or media queries.' },
      { text: 'It disables pinch-to-zoom accessibility', isCorrect: false, explanation: 'width=device-width preserves zoom cleanly.' }
    ],
    idealAnswer: 'The viewport meta tag sets the layout viewport width to match the physical device width at 1.0 zoom scale so CSS media queries evaluate accurately on mobile devices.',
    concepts: ['Viewport Meta', 'Mobile-First CSS', 'Media Queries']
  }),
  buildTech({
    title: 'let, const, and var Scoping Differences',
    prompt: 'Compare block scoping, hoisting, and reassignment rules across var, let, and const in JavaScript.',
    slug: 'javascript-core',
    level: 'easy',
    a: 1.8,
    b: -2.0,
    idealAnswer: 'var is function-scoped and hoisted with undefined initialization. let and const are block-scoped and reside in the Temporal Dead Zone (TDZ) until declaration. const prevents binding reassignment while allowing object/array interior mutations.',
    concepts: ['Block Scope', 'TDZ', 'Hoisting', 'Immutability']
  }),
  buildMcq({
    title: 'Strict Equality (===) vs Loose Equality (==)',
    prompt: 'What is the key difference between === and == in JavaScript comparisons?',
    slug: 'javascript-core',
    level: 'easy',
    a: 1.7,
    b: -1.9,
    options: [
      { text: '=== checks both value and type without implicit coercion, whereas == coerces operand types before comparing', isCorrect: true, explanation: 'Strict equality avoids subtle type coercion bugs like "" == 0 being true.' },
      { text: '=== compares memory references even for primitive numbers', isCorrect: false, explanation: 'Primitives are compared by value.' },
      { text: '== throws a TypeError on mismatched types', isCorrect: false, explanation: '== coerces mismatched types instead of throwing.' },
      { text: '=== works only on strings', isCorrect: false, explanation: '=== applies to all JS values.' }
    ],
    idealAnswer: '=== enforces strict equality (same type and value without coercion), while == applies abstract equality coercion rules.',
    concepts: ['Type Coercion', 'Strict Equality', 'JavaScript Fundamentals']
  }),
  buildTech({
    title: 'Promises vs Callbacks for Asynchronous Code',
    prompt: 'How do JavaScript Promises solve callback hell and simplify error propagation?',
    slug: 'javascript-async',
    level: 'easy',
    a: 1.8,
    b: -1.8,
    idealAnswer: 'Promises represent an eventual completion or failure value and support flat chaining via .then() and centralized error handling via .catch() or async/await try/catch, avoiding deeply nested callback pyramids and double-callback bugs.',
    concepts: ['Promises', 'Promise Chaining', 'Error Propagation']
  }),
  buildMcq({
    title: 'async / await Syntax Behavior',
    prompt: 'What does an async function always return in JavaScript?',
    slug: 'javascript-async',
    level: 'easy',
    a: 1.7,
    b: -1.7,
    options: [
      { text: 'A Promise resolving to the returned value (or rejecting with thrown errors)', isCorrect: true, explanation: 'Even synchronous return values inside async functions are wrapped in Promise.resolve().' },
      { text: 'The raw synchronous value whenever await is omitted', isCorrect: false, explanation: 'async functions always return a Promise.' },
      { text: 'A generator iterator object', isCorrect: false, explanation: 'function* returns a generator; async returns a Promise.' },
      { text: 'undefined unless a callback is supplied', isCorrect: false, explanation: 'Return values resolve the returned Promise.' }
    ],
    idealAnswer: 'An async function always returns a Promise: returning a value resolves it, and throwing an error rejects it.',
    concepts: ['async/await', 'Promises', 'Asynchronous JS']
  }),
  buildTech({
    title: 'TypeScript type vs interface Basics',
    prompt: 'When defining object shapes in TypeScript, what are the key differences between interface and type aliases?',
    slug: 'typescript-fundamentals',
    level: 'easy',
    a: 1.7,
    b: -1.6,
    idealAnswer: 'Both describe object shapes and support extension. Interfaces support declaration merging and are idiomatic for public object contracts/classes, while type aliases can additionally express unions, primitives, tuples, and mapped types.',
    concepts: ['TypeScript', 'Interfaces', 'Union Types']
  }),
  buildMcq({
    title: 'React Props vs Component State',
    prompt: 'What distinguishes props from state inside a React functional component?',
    slug: 'react-fundamentals',
    level: 'easy',
    a: 1.8,
    b: -1.5,
    options: [
      { text: 'Props are read-only inputs passed from a parent, whereas state is local mutable data owned by the component', isCorrect: true, explanation: 'Mutating props directly violates unidirectional data flow.' },
      { text: 'Changing props never causes re-renders', isCorrect: false, explanation: 'Updated props trigger re-rendering of the child component.' },
      { text: 'State is shared globally across tabs automatically', isCorrect: false, explanation: 'Component state is scoped to that mounted instance.' },
      { text: 'Props can only pass primitive strings', isCorrect: false, explanation: 'Props can pass functions, objects, JSX, and arrays.' }
    ],
    idealAnswer: 'Props flow downward from parent to child as immutable configuration/data; state is managed internally with useState/useReducer and triggers UI updates when changed.',
    concepts: ['React Props', 'Unidirectional Data Flow', 'State']
  }),
  buildTech({
    title: 'React List Rendering and key Prop Purpose',
    prompt: 'Why should React list items use stable unique IDs rather than array indices as the key prop?',
    slug: 'react-virtual-dom',
    level: 'easy',
    a: 1.8,
    b: -1.4,
    idealAnswer: 'React uses key to match elements across renders during reconciliation. Using array index causes incorrect DOM/state reuse when items are inserted, deleted, or reordered, leading to stale input values or broken animations.',
    concepts: ['Reconciliation', 'Key Prop', 'List Rendering']
  }),
  buildMcq({
    title: 'useEffect Dependency Array Basics',
    prompt: 'When does a useEffect(fn, []) hook with an empty dependency array execute?',
    slug: 'react-hooks',
    level: 'easy',
    a: 1.8,
    b: -1.3,
    options: [
      { text: 'Once after initial mount (plus cleanup before unmount)', isCorrect: true, explanation: 'Empty dependency array tells React the effect depends on no reactive values.' },
      { text: 'Before every single render pass synchronously', isCorrect: false, explanation: 'Effects run asynchronously after paint; empty array runs once.' },
      { text: 'Never unless triggered by Redux', isCorrect: false, explanation: 'It always runs after mount.' },
      { text: 'Only when props change', isCorrect: false, explanation: 'That requires listing those props in the dependency array.' }
    ],
    idealAnswer: 'An empty [] dependency array runs the effect once after mount and invokes its optional cleanup function on component unmount.',
    concepts: ['useEffect', 'Lifecycle', 'Cleanup']
  }),
  buildTech({
    title: 'useRef vs useState for Non-Visual Values',
    prompt: 'When is useRef preferable to useState in a React component?',
    slug: 'react-hooks',
    level: 'easy',
    a: 1.8,
    b: -1.2,
    idealAnswer: 'Use useRef for mutable values that must persist across renders without triggering a re-render when updated—such as DOM element references, timer IDs, or previous render metrics.',
    concepts: ['useRef', 'Render Avoidance', 'DOM References']
  }),
  buildMcq({
    title: 'LocalStorage vs SessionStorage Lifetime',
    prompt: 'How does sessionStorage differ from localStorage in web browsers?',
    slug: 'browser-storage-service-workers',
    level: 'easy',
    a: 1.7,
    b: -1.2,
    options: [
      { text: 'sessionStorage is cleared when the page tab/session closes, whereas localStorage persists across browser restarts', isCorrect: true, explanation: 'Both are origin-scoped (~5 MB), differing in lifetime and tab isolation.' },
      { text: 'sessionStorage is encrypted automatically by TLS', isCorrect: false, explanation: 'Both store plaintext strings on the client.' },
      { text: 'localStorage is automatically sent on every HTTP Cookie header', isCorrect: false, explanation: 'Only Cookies attach to HTTP headers.' },
      { text: 'sessionStorage holds unlimited gigabytes of binary data', isCorrect: false, explanation: 'Use IndexedDB for large binary datasets.' }
    ],
    idealAnswer: 'localStorage persists across tab closures and browser restarts within an origin, while sessionStorage is scoped to a single browser tab session.',
    concepts: ['Web Storage API', 'localStorage', 'sessionStorage']
  }),
  buildTech({
    title: 'Tailwind Utility Classes and Responsive Prefixes',
    prompt: 'In Tailwind CSS, what does class="w-full md:w-1/2 lg:w-1/3" specify at each viewport size?',
    slug: 'responsive-design-tailwind',
    level: 'easy',
    a: 1.7,
    b: -1.1,
    idealAnswer: 'Tailwind uses mobile-first min-width breakpoints: 100% width on small screens by default, 50% width starting at md (>=768px), and 33.3% width starting at lg (>=1024px).',
    concepts: ['Mobile-First Breakpoints', 'Tailwind Utilities', 'Responsive Grid']
  }),
  buildMcq({
    title: 'Vite Development Server HMR Speed',
    prompt: 'Why is Vite dev startup significantly faster than legacy bundlers on large React apps?',
    slug: 'frontend-build-tools-vite',
    level: 'easy',
    a: 1.7,
    b: -1.0,
    options: [
      { text: 'Vite serves unbundled native ES modules on demand and pre-bundles dependencies with esbuild', isCorrect: true, explanation: 'Only the modules needed for the active route are transformed and served over HTTP.' },
      { text: 'Vite skips JavaScript parsing and sends raw JSX to Chrome', isCorrect: false, explanation: 'Browsers cannot run JSX directly; Vite transforms files lazily on request.' },
      { text: 'Vite compiles React components into WebAssembly at startup', isCorrect: false, explanation: 'React runs as JavaScript.' },
      { text: 'Vite caches files inside DNS TXT records', isCorrect: false, explanation: 'Caching uses HTTP headers and node_modules/.vite.' }
    ],
    idealAnswer: 'Vite separates rarely changing vendor dependencies (pre-bundled once using Go-based esbuild) from source files served lazily via native ESM, enabling instant startup and sub-50ms HMR.',
    concepts: ['Vite', 'Native ESM', 'esbuild', 'HMR']
  }),
  buildTech({
    title: 'Controlled vs Uncontrolled React Form Inputs',
    prompt: 'Compare controlled components and uncontrolled inputs in React forms.',
    slug: 'react-fundamentals',
    level: 'easy',
    a: 1.7,
    b: -0.9,
    idealAnswer: 'Controlled inputs store their current value in React state via value and onChange, giving instant validation/formatting control. Uncontrolled inputs let the DOM hold the value accessed via ref or FormData on submit, minimizing per-keystroke re-renders.',
    concepts: ['Controlled Inputs', 'Forms', 'onChange']
  }),
  buildTech({
    title: 'Redux Unidirectional Action-Reducer-Store Flow',
    prompt: 'Trace the lifecycle of updating state in Redux Toolkit when a user clicks an "Add Item" button.',
    slug: 'state-management-redux',
    level: 'easy',
    a: 1.7,
    b: -0.9,
    idealAnswer: '1) UI dispatches an action creator generated by createSlice. 2) Redux store invokes the slice reducer with current state and action (using Immer safely). 3) Store persists new state and notifies subscribed useSelector components.',
    concepts: ['Redux Toolkit', 'Dispatch', 'Pure Reducers']
  }),
  buildTech({
    title: 'Zustand Minimal Store Creation & Selector Subscriptions',
    prompt: 'How do you create a Zustand store and subscribe a component to a single slice field without unnecessary re-renders?',
    slug: 'state-management-zustand',
    level: 'easy',
    a: 1.7,
    b: -0.8,
    idealAnswer: 'Define create((set) => ({ count: 0, inc: () => set((s) => ({ count: s.count + 1 })) })). Components select via useStore((state) => state.count) so only components depending on changed keys re-render.',
    concepts: ['Zustand', 'Atomic Selectors', 'Client State']
  }),
  buildTech({
    title: 'Lazy Loading Routes with React.lazy and Suspense',
    prompt: 'How do React.lazy() and <Suspense fallback={...}> reduce initial JavaScript bundle size?',
    slug: 'web-performance-vitals',
    level: 'easy',
    a: 1.8,
    b: -0.8,
    idealAnswer: 'React.lazy(() => import("./Dashboard")) instructs Vite/Rollup to split the route into a separate async chunk fetched only when rendered. <Suspense> displays a fallback skeleton until the chunk downloads.',
    concepts: ['Code Splitting', 'React.lazy', 'Initial JS Budget']
  }),
  buildMcq({
    title: 'Preventing Default Form Submit Behavior',
    prompt: 'Why is e.preventDefault() called in a React form onSubmit handler?',
    slug: 'javascript-core',
    level: 'easy',
    a: 1.6,
    b: -2.2,
    options: [
      { text: 'To stop the browser from executing a full-page HTTP navigation reload', isCorrect: true, explanation: 'SPAs submit forms asynchronously via fetch/Axios instead of reloading the page.' },
      { text: 'To encrypt password fields before rendering', isCorrect: false, explanation: 'TLS encrypts transport; preventDefault cancels browser default action.' },
      { text: 'To stop CSS animations during typing', isCorrect: false, explanation: 'Unrelated to animations.' },
      { text: 'To automatically clear React Query cache', isCorrect: false, explanation: 'Cache invalidation is manual.' }
    ],
    idealAnswer: 'Calling e.preventDefault() suppresses native HTML form submission navigation so JavaScript/React can validate and submit JSON asynchronously via fetch or Axios.',
    concepts: ['DOM Events', 'preventDefault', 'SPA Forms']
  }),
  buildTech({
    title: 'ARIA Role Button vs Native <button>',
    prompt: 'Why should you prefer a native <button> over <div role="button"> for clickable UI controls?',
    slug: 'html-semantics-a11y',
    level: 'easy',
    a: 1.7,
    b: -0.7,
    idealAnswer: 'Native <button> provides built-in keyboard focusability (tabIndex=0), Enter/Space activation handlers, disabled state semantics, and screen reader announcements automatically without custom JavaScript key listeners.',
    concepts: ['Semantic Buttons', 'Keyboard Navigation', 'ARIA Best Practices']
  }),
  buildTech({
    title: 'TypeScript Generics Basic Function Example',
    prompt: 'Write a simple generic function identity<T>(value: T): T and explain why generics preserve type safety compared to any.',
    slug: 'typescript-fundamentals',
    level: 'easy',
    a: 1.8,
    b: -0.6,
    idealAnswer: 'function identity<T>(val: T): T { return val; } captures the caller-supplied type T and enforces that the return type matches the input type, whereas any discards all compile-time checks.',
    concepts: ['TypeScript Generics', 'Type Safety', 'Type Inference']
  }),

  // MEDIUM (20 items covering b in [-0.5, 0.5])
  buildTech({
    title: 'Promise.all vs Promise.allSettled vs Promise.race',
    prompt: 'Compare Promise.all, Promise.allSettled, and Promise.race error handling behaviors for parallel API requests.',
    slug: 'javascript-async',
    level: 'medium',
    a: 1.8,
    b: -0.5,
    idealAnswer: 'Promise.all rejects immediately if any single promise fails (fail-fast). Promise.allSettled waits for every promise to complete and returns status/value/reason objects for each. Promise.race settles as soon as the very first promise resolves or rejects.',
    concepts: ['Promise Combinators', 'Fail-Fast', 'Parallel Requests']
  }),
  buildTech({
    title: 'React Stale Closure Bug in Event Listeners & Timers',
    prompt: 'Why can setInterval callbacks inside useEffect read outdated state values, and how do functional updates or refs resolve it?',
    slug: 'react-hooks',
    level: 'medium',
    a: 1.9,
    b: -0.4,
    idealAnswer: 'An effect with [] dependencies closes over initial render state variables. Fixes: use functional state updates setCount(c => c + 1), include dependencies cleanly with cleanup, or read latest state through a synced useRef.',
    concepts: ['Stale Closures', 'Functional Updates', 'useEffect']
  }),
  buildTech({
    title: 'Debouncing vs Throttling High-Frequency UI Events',
    prompt: 'When should debounce be used vs throttle in React search bars and scroll/webcam handlers?',
    slug: 'javascript-async',
    level: 'medium',
    a: 1.8,
    b: -0.3,
    idealAnswer: 'Debounce waits until a quiet period after the last event (ideal for typeahead API calls). Throttle guarantees execution at most once per fixed interval during continuous input (ideal for resize, scroll, or proctoring frame ticks).',
    concepts: ['Debounce', 'Throttle', 'UI Performance']
  }),
  buildMcq({
    title: 'TypeScript Utility Types: Pick, Omit, Partial',
    prompt: 'Which TypeScript utility type constructs a new type with all properties of User made optional?',
    slug: 'typescript-fundamentals',
    level: 'medium',
    a: 1.7,
    b: -0.3,
    options: [
      { text: 'Partial<User>', isCorrect: true, explanation: 'Partial<T> marks every property of T as optional (?:).' },
      { text: 'Required<User>', isCorrect: false, explanation: 'Required<T> removes optional modifiers.' },
      { text: 'Pick<User, "id">', isCorrect: false, explanation: 'Pick selects a subset of keys.' },
      { text: 'Readonly<User>', isCorrect: false, explanation: 'Readonly prevents property reassignment.' }
    ],
    idealAnswer: 'Partial<T> sets all properties optional (ideal for PATCH payloads), Pick<T, K> selects specific properties, and Omit<T, K> excludes keys.',
    concepts: ['Mapped Types', 'Partial', 'Utility Types']
  }),
  buildTech({
    title: 'TanStack Query Cache Invalidation & Stale-While-Revalidate',
    prompt: 'How do staleTime, gcTime, and queryClient.invalidateQueries() prevent redundant fetches across dashboards?',
    slug: 'state-management-zustand',
    level: 'medium',
    a: 1.8,
    b: -0.2,
    idealAnswer: 'staleTime defines how long cached data stays fresh without background refetching while deduping concurrent mounts. Mutations call invalidateQueries(["key"]) to mark entries stale and refresh active views seamlessly.',
    concepts: ['TanStack Query', 'Request Deduplication', 'SWR']
  }),
  buildTech({
    title: 'Image Optimization: WebP, Width/Height & fetchPriority',
    prompt: 'How do converting PNGs to WebP, setting explicit width/height, and setting loading="lazy" below the fold boost Lighthouse scores?',
    slug: 'web-performance-vitals',
    level: 'medium',
    a: 1.8,
    b: -0.1,
    idealAnswer: 'WebP shrinks payload sizes by ~30-70% reducing LCP. Explicit width/height attributes reserve layout geometry before decode preventing CLS. loading="lazy" avoids competing with hero assets on initial load.',
    concepts: ['WebP', 'CLS Prevention', 'LCP']
  }),
  buildTech({
    title: 'Avoiding Excessive Re-Renders with React.memo & useMemo',
    prompt: 'When does wrapping a component in React.memo fail to prevent re-renders if inline object/callback props are passed?',
    slug: 'react-virtual-dom',
    level: 'medium',
    a: 1.9,
    b: 0.0,
    idealAnswer: 'React.memo performs shallow reference equality on props. Passing inline literals ({ a: 1 }) or un-memoized arrow functions creates new object references on every parent render, defeating React.memo unless paired with useMemo/useCallback.',
    concepts: ['React.memo', 'Referential Equality', 'useCallback']
  }),
  buildTech({
    title: 'CSS Grid Auto-Fit vs Auto-Fill Responsive Cards',
    prompt: 'Explain grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)) and how auto-fit differs from auto-fill.',
    slug: 'css-flexbox-grid',
    level: 'medium',
    a: 1.7,
    b: 0.0,
    idealAnswer: 'Both create responsive wrapping tracks of at least 260px. When a row has fewer items than capacity, auto-fit collapses empty tracks to 0 so existing cards stretch across 1fr, whereas auto-fill preserves empty track space.',
    concepts: ['CSS Grid', 'minmax()', 'auto-fit vs auto-fill']
  }),
  buildTech({
    title: 'Redux Toolkit createAsyncThunk Lifecycle States',
    prompt: 'Describe how extraReducers handles pending, fulfilled, and rejected actions from createAsyncThunk.',
    slug: 'state-management-redux',
    level: 'medium',
    a: 1.8,
    b: 0.1,
    idealAnswer: 'createAsyncThunk auto-dispatches <prefix>/pending before awaiting, then <prefix>/fulfilled with payload or <prefix>/rejected on failure. extraReducers attaches builders for loading spinners and normalized error state.',
    concepts: ['createAsyncThunk', 'extraReducers', 'Async State']
  }),
  buildTech({
    title: 'Sanitizing User HTML vs JSX Auto-Escaping for XSS Defense',
    prompt: 'When JSX auto-escapes variables cleanly, what risks arise with dangerouslySetInnerHTML or href="javascript:..." links?',
    slug: 'sqli-xss-prevention',
    level: 'medium',
    a: 1.8,
    b: 0.1,
    idealAnswer: 'JSX escapes text nodes automatically, blocking <script> injection. However dangerouslySetInnerHTML injects raw HTML unless scrubbed by DOMPurify, and unvalidated href URLs starting with javascript: execute scripts on click.',
    concepts: ['XSS Prevention', 'DOMPurify', 'URL Scheme Validation']
  }),
  buildTech({
    title: 'Vite Manual Chunk Splitting Strategy (manualChunks)',
    prompt: 'How do manualChunks in vite.config.js prevent landing pages from loading heavy libraries like Monaco Editor or Recharts?',
    slug: 'frontend-build-tools-vite',
    level: 'medium',
    a: 1.8,
    b: 0.2,
    idealAnswer: 'Combining React.lazy route boundaries with Rollup manualChunks groups shared heavy vendors (e.g. monaco, reactflow, recharts) into isolated chunks loaded only on routes that import them, preserving long-term vendor cache hits.',
    concepts: ['manualChunks', 'Rollup Splitting', 'First-Load JS']
  }),
  buildTech({
    title: 'Preconnect and Preload Resource Hints in index.html',
    prompt: 'Contrast <link rel="preconnect"> with <link rel="preload"> and when each improves Critical Rendering Path.',
    slug: 'web-performance-vitals',
    level: 'medium',
    a: 1.8,
    b: 0.2,
    idealAnswer: 'preconnect warms DNS, TCP, and TLS handshakes for third-party or API origins ahead of requests. preload prioritizes fetching a known critical resource (e.g. hero image or font) needed on initial paint.',
    concepts: ['Resource Hints', 'preconnect', 'preload']
  }),
  buildTech({
    title: 'Shared Dependencies Between Micro-Frontends Without Version Drift',
    prompt: 'In Module Federation, how do singleton: true and requiredVersion prevent loading duplicate React copies at runtime?',
    slug: 'micro-frontends',
    level: 'medium',
    a: 1.8,
    b: 0.3,
    idealAnswer: 'React throws invalid hook call errors if two React copies exist. Marking react and react-dom as singleton: true with compatible semver ranges ensures host and remotes share one initialized React runtime instance.',
    concepts: ['Module Federation', 'Singletons', 'Micro-Frontends']
  }),
  buildTech({
    title: 'Tailwind Design Tokens & Custom CSS Variables Strategy',
    prompt: 'How do CSS custom properties mapped inside tailwind.config.js simplify dark mode theming without duplicating utility classes?',
    slug: 'responsive-design-tailwind',
    level: 'medium',
    a: 1.7,
    b: 0.3,
    idealAnswer: 'Define semantic CSS variables (--bg-surface, --text-primary) overridden on .dark / data-theme selectors, and map Tailwind colors cleanly, keeping classes theme-agnostic.',
    concepts: ['Design Tokens', 'CSS Variables', 'Tailwind Theming']
  }),
  buildTech({
    title: 'Focus Trapping & Escape Handling in Accessible Modals',
    prompt: 'What keyboard accessibility invariants must an accessible dialog modal enforce according to WAI-ARIA?',
    slug: 'html-semantics-a11y',
    level: 'medium',
    a: 1.8,
    b: 0.3,
    idealAnswer: 'Add role="dialog" and aria-modal="true", move initial focus inside the modal on open, trap Tab/Shift+Tab cycling within the dialog, close on Escape, and restore focus to the triggering button upon close.',
    concepts: ['Focus Trap', 'WAI-ARIA Dialog', 'Keyboard A11y']
  }),
  buildTech({
    title: 'Cache-First vs Network-First Service Worker Caching Strategies',
    prompt: 'Which assets suit Cache-First vs Network-First strategies in a PWA Service Worker?',
    slug: 'browser-storage-service-workers',
    level: 'medium',
    a: 1.8,
    b: 0.4,
    idealAnswer: 'Use Cache-First for content-hashed immutable static assets (JS/CSS bundles, fonts, static icons). Use Network-First (with cached offline fallback) or Stale-While-Revalidate for dynamic HTML or frequently updated API JSON.',
    concepts: ['Service Worker', 'Cache-First', 'Network-First']
  }),
  buildTech({
    title: 'Handling ES Module Workers & Vite Worker Bundling',
    prompt: 'Why do modern browsers require worker: { format: "es" } when Web Workers dynamically import large dependencies?',
    slug: 'frontend-build-tools-vite',
    level: 'medium',
    a: 1.8,
    b: 0.4,
    idealAnswer: 'IIFE classic workers do not allow code-split dynamic import() chunks in Vite/Rollup builds. Setting worker.format = "es" preserves native ES module chunking for worker-only lazy models.',
    concepts: ['Web Workers', 'ES Modules', 'Dynamic Import']
  }),
  buildTech({
    title: 'Detecting and Fixing React Virtualization Scroll Jank',
    prompt: 'How does react-window (FixedSizeList) maintain 60 fps scrolling over 10,000 dashboard rows?',
    slug: 'react-virtual-dom',
    level: 'medium',
    a: 1.8,
    b: 0.4,
    idealAnswer: 'Windowing mounts only the ~15-20 DOM rows intersecting the scroll viewport plus a tiny overscan buffer, keeping layout, style recalc, and React reconciliation O(viewport) instead of O(N).',
    concepts: ['react-window', 'Virtualization', 'DOM Budget']
  }),
  buildTech({
    title: 'Fetch AbortController Cleanup in Search Effects',
    prompt: 'How does AbortController prevent out-of-order race conditions when rapid search inputs trigger overlapping fetch calls?',
    slug: 'javascript-async',
    level: 'medium',
    a: 1.8,
    b: 0.5,
    idealAnswer: 'Passing signal from new AbortController() into fetch() and calling controller.abort() inside useEffect cleanup cancels superseded requests immediately and prevents slower stale responses from overwriting newer UI results.',
    concepts: ['AbortController', 'Race Conditions', 'Request Cancellation']
  }),
  buildTech({
    title: 'Strict Event Delegation & Bubbling vs Capturing Phases',
    prompt: 'Explain event capturing vs bubbling and how event delegation lowers memory usage in large tables.',
    slug: 'javascript-core',
    level: 'medium',
    a: 1.7,
    b: 0.5,
    idealAnswer: 'DOM events travel down from window to target (capture), fire on target, then bubble up. Delegation attaches a single parent listener inspecting event.target.closest("[data-id]"), eliminating hundreds of child listeners.',
    concepts: ['Event Bubbling', 'Event Delegation', 'DOM Performance']
  }),

  // HARD (2 items) + EXPERT (4 items covering b in [1.7, 2.5])
  buildTech({
    title: 'Sub-50ms Main Thread Frame Budget & OffscreenCanvas Transfer',
    prompt: 'How do OffscreenCanvas and createImageBitmap transferable objects keep browser main-thread long tasks under 50 ms during CV inference?',
    slug: 'web-performance-vitals',
    level: 'hard',
    a: 1.9,
    b: 1.1,
    idealAnswer: 'createImageBitmap(video) creates an offscreen bitmap handle transferred zero-copy to a Web Worker where OffscreenCanvas + WebGL/WASM run vision models off the UI thread, freeing main-thread 16.6ms RAF loops.',
    concepts: ['OffscreenCanvas', 'ImageBitmap Transfer', 'INP Optimization']
  }),
  buildTech({
    title: 'Cross-App Routing & State Isolation in Micro-Frontends',
    prompt: 'How should independent micro-frontends avoid URL history collisions and leaked global styles when mounted inside a shell app?',
    slug: 'micro-frontends',
    level: 'hard',
    a: 1.9,
    b: 1.2,
    idealAnswer: 'Assign disjoint base route prefixes managed by the shell router, dispatch custom DOM navigation events rather than competing window.history patches, and isolate CSS via Tailwind prefixes, CSS Modules, or Shadow DOM.',
    concepts: ['Micro-Frontend Routing', 'Style Isolation', 'Shell Architecture']
  }),
  buildTech({
    title: 'React Concurrent Transitions & Tearing Prevention (useSyncExternalStore)',
    prompt: 'What is "tearing" in concurrent rendering, and how does useSyncExternalStore guarantee consistent external store reads across paused renders?',
    slug: 'react-virtual-dom',
    level: 'expert',
    a: 2.0,
    b: 1.8,
    roundType: 'system_design',
    idealAnswer: 'Tearing occurs when an external mutable store changes while a concurrent render is yielded, making two components show different versions of the same state. useSyncExternalStore verifies snapshot consistency and forces synchronous restart on mutation.',
    concepts: ['Concurrent Tearing', 'useSyncExternalStore', 'Fiber Transitions']
  }),
  buildTech({
    title: 'Zero-Copy SharedArrayBuffer Ring Buffers Between UI & Audio/Vision Workers',
    prompt: 'Design a lock-free SharedArrayBuffer audio/video ring buffer with COOP/COEP headers for browser multi-threaded pipelines.',
    slug: 'browser-storage-service-workers',
    level: 'expert',
    a: 2.0,
    b: 2.0,
    roundType: 'system_design',
    idealAnswer: 'Enable Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp to unlock SharedArrayBuffer, then coordinate producer/consumer read-write pointers via Atomics.load/store/wait without GC copying.',
    concepts: ['SharedArrayBuffer', 'Atomics', 'COOP/COEP']
  }),
  buildTech({
    title: 'Custom Vite/Rollup AST Plugin for Tree-Shaking Dead Telemetry',
    prompt: 'Architect a Rollup transform hook or custom Vite plugin that eliminates debug-only instrumentation and checks circular chunk imports cleanly.',
    slug: 'frontend-build-tools-vite',
    level: 'expert',
    a: 1.9,
    b: 2.2,
    roundType: 'system_design',
    idealAnswer: 'Use Rollup resolveId/transform hooks with MagicString to preserve source maps while rewriting AST/macro markers, marking pure modules sideEffects: false, and inspecting generateBundle chunk graphs for unexpected circular imports.',
    concepts: ['Rollup Plugins', 'Source Maps', 'Tree Shaking']
  }),
  buildTech({
    title: 'Sub-Pixel Layout Thrashing Elimination & Compositor-Only Animations',
    prompt: 'Why do animating top/left trigger Layout + Paint + Composite while transform/opacity stay on the GPU compositor thread?',
    slug: 'web-performance-vitals',
    level: 'expert',
    a: 2.0,
    b: 2.4,
    idealAnswer: 'Geometric properties invalidate layout geometry and paint bitmaps each frame. transform and opacity promote layers onto the compositor thread so GPU matrix/alpha updates bypass main-thread Layout/Paint entirely.',
    concepts: ['Compositor Thread', 'Critical Rendering Path', 'Reflow vs Repaint']
  })
];

export default expandedFrontendQuestions;
