// Running version - the label the app shows for the code it is running
// (ADR-018). A bundle is stamped with the commit SHA it was made from; a
// bundle without a stamp shows the marker its platform gives it.

const SHORT_SHA_LENGTH = 7;

export const runningVersionLabel = (
  commitSha: string | undefined,
  unstampedMarker: string,
): string => {
  const sha = (commitSha ?? '').trim();
  return sha === '' ? unstampedMarker : sha.slice(0, SHORT_SHA_LENGTH);
};
