/** A page of ours to return to after sign-in. Anything else becomes the home page. */
export function safeNextPath(next: string | null | undefined): string {
  // Browsers read "//host" and "/\host" as another site, and drop tabs and newlines first.
  if (!next || !/^\/(?![/\\])[^\\\u0000-\u001f]*$/.test(next)) return "/";
  return next;
}
