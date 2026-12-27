/**
 * English dictionary.
 *
 * Every UI string in the site lives here. Established keywords (Timeline, Map,
 * Categories, Login, Blog, Tags, Powered by, Admin, ...) are kept as they are;
 * everything else is English with a warm, personal tone — the same voice as
 * the sign-in intro.
 *
 * Adding another language means copying this file and translating the values.
 * The `Translations` type in ./index.ts is derived from the dictionaries, so a
 * missing or misspelled key in a future dictionary fails `astro check`.
 *
 * Strings that contain markup are split into their text parts; the markup
 * stays in the template. Interpolations are functions so the call sites read
 * naturally and the parameter types are checked.
 */
export const en = {
  common: {
    allPosts: "All posts",
    browseAllPosts: "Browse all posts",
    backToFirstPage: "Back to the beginning",
    firstPage: "To the beginning",
    noMorePosts: "You've seen everything",
    untitled: "Untitled",
    signIn: "Login",
    signOut: "Logout",
    search: "Search",
    searchPosts: "Search posts",
    tags: "Tags",
    readArticle: "Read post",
    continueReading: "Continue reading",
    published: "Published",
    readingTime: "Reading time",
    minRead: (minutes: number) => `${minutes} min read`,
    minutes: (minutes: number) => `${minutes} min`,
    author: (count: number) => (count === 1 ? "Author" : "Authors"),
    postsCount: (count: number) => `${count} ${count === 1 ? "post" : "posts"}`,
    placesCount: (count: number) => `${count} ${count === 1 ? "place" : "places"}`,
  },
  base: {
    main: "Main content",
    site: "Website",
    admin: "Admin",
    navigate: "Navigation",
    colorTheme: "Color theme",
    light: "Light",
    dark: "Dark",
    system: "System",
    poweredBy: "Powered by",
    skipToContent: "Skip to content",
  },
  home: {
    eyebrow: "Blog",
    noPosts: "There's nothing to read here yet",
    noPostsLead: "There's room here for your first post.",
    createPost: "Write your first post",
    latestPosts: "Latest posts",
    viewAll: "View all",
    viewAllHidden: " posts",
    loginPromptTitle: "Sign in with your email",
    loginPromptLead:
      "Here you can read all our posts and see our photos. If you've signed in before, you can simply use the same email address again.",
  },
  postsIndex: {
    title: "All posts",
    description: "All blog posts at a glance",
    eyebrow: "Archive",
    lead: "All the posts are here — newest first.",
    noPosts: "There's nothing to read here yet",
    noPostsLead: "As soon as a post is published, it'll show up here.",
    end: "You've reached the end of the archive.",
  },
  post: {
    onThisPage: "On this page",
    discussion: "Discussion",
    moreFromBlogHidden: "More posts from the blog",
  },
  search: {
    title: (query: string) => (query ? `Search: ${query}` : "Search"),
    description: "Search blog posts",
    eyebrow: "Search",
    question: "What are you looking for?",
    postsLabel: "Posts",
    hint: "We search titles and the full text. Not sure where to start?",
    count: (amount: number, hasMore: boolean) =>
      hasMore ? `Top ${amount} results` : `${amount} ${amount === 1 ? "result" : "results"}`,
    forQuery: "for",
    noResults: (query: string) => `Nothing found for “${query}”`,
    noResultsLead:
      "Try a different spelling or fewer words? You can also just browse all posts.",
  },
  category: {
    title: (label: string) => `${label} posts`,
    description: (label: string) => `All posts in ${label}`,
    eyebrow: "Category",
    fallbackDescription: (label: string) => `Posts in ${label}, newest first.`,
    emptyTitle: "Nothing here yet",
    emptyLead: (label: string) => `There are no posts in ${label} yet.`,
    endLead: "That's all the posts in this category.",
  },
  tag: {
    title: (label: string) => `Posts tagged “${label}”`,
    description: (label: string) => `All posts tagged ${label}`,
    eyebrow: "Tag",
    fallbackDescription: (label: string) => `Posts tagged ${label}, newest first.`,
    emptyTitle: "Nothing here yet",
    emptyLead: (label: string) => `No posts are tagged ${label} yet.`,
    endLead: "That's all the posts with this tag.",
  },
  categories: {
    title: "Categories",
    description: "All categories and their posts.",
    eyebrow: "Browse",
    lead: "Every topic with published posts.",
    empty: "No categories with posts yet.",
  },
  login: {
    title: "Login",
    description: "Sign in to read all posts.",
    eyebrow: "Members",
    lead: "So glad you stopped by our travel blog! Enter your email here and we'll send you a sign-in link :)",
    signedIn: "Signed in",
    signedInAs: "You are signed in as",
    backToSite: "Back to the website",
    manageMembers: "Manage members",
    memberOnly: "This area is for members only. Sign in to continue.",
    linkExpired: "This link has expired or has already been used. Just request a new one.",
    button: "Send sign-in link",
    success:
      "If your address is on the list, the link is on its way. Check your inbox — and your spam folder if it's not there.",
  },
  loginConfirm: {
    title: "Sign in",
    description: "Confirm your sign-in link.",
    eyebrow: "Members",
    heading: "Almost there",
    lead: "One click and you're signed in. The link works once.",
    remember: "Keep me signed in (30 days)",
    rememberHint: "Without this checked, you'll stay signed in for this browser session only.",
    button: "Sign in now",
    expired: "Link expired?",
    requestNew: "Request a new one",
  },
  noAccess: {
    title: "No access",
    description: "This post is for a different group.",
    eyebrow: "No access",
    heading: "This post is for a different group",
    lead: "You're signed in, but not in the group this post is meant for. If you'd like to be added, just let us know.",
    readOther: "Read other posts",
  },
  notFound: {
    title: "Page not found",
    code: "Error 404",
    heading: "Page not found",
    lead: "The page you're looking for no longer exists or has moved.",
    goHome: "Back to the homepage",
    browsePosts: "Browse posts",
    searchPlaceholder: "Or search posts",
  },
  timeline: {
    title: "Timeline",
    description: "All posts in order — oldest to newest, grouped by category.",
    eyebrow: "Travel",
    lead: "All posts in order — oldest to newest, grouped by category.",
    uncategorised: "Uncategorized",
    membersOnly: "The timeline is for members only.",
    signInToSee: "to see it.",
    onlyThisCategory: "Only this category",
  },
  map: {
    title: "Map",
    description: "All posts with coordinates on a map.",
    eyebrow: "Browse",
    heading: "Map",
    lead: "Every post with a location becomes a pin. Click one to open the post.",
    empty: "No posts have coordinates yet.",
    membersOnly: "The map is for members only.",
    signInToSee: "to see the places.",
    withoutLocation: (count: number) =>
      `${count} ${count === 1 ? "post doesn't" : "posts don't"} have a location yet — add latitude and longitude in the editor.`,
    ariaLabel: "Map of posts",
  },
  pagination: {
    label: "Pagination",
    first: "First page",
    next: "Next page",
  },
  authForm: {
    empty: "Please enter an email address.",
    error: "That didn't work. Please try again in a moment.",
    label: "Email address",
    placeholder: "you@example.com",
  },
  loginEmail: {
    subject: (siteName: string) => `Your sign-in link for ${siteName}`,
    text: (url: string) =>
      `Hi! Here's your sign-in link:\n\n${url}\n\nThe link is valid for 15 minutes and works once. If you didn't request it, you can simply ignore this email.`,
    html: (url: string) =>
      `<p>Hi! Here's your sign-in link:</p><p><a href="${url}">Sign in</a></p><p>The link is valid for 15 minutes and works once. If you didn't request it, you can simply ignore this email.</p>`,
  },
} as const;
