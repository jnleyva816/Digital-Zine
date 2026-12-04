// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ViewBeacon } from "./ViewBeacon";

// DIG-116: the zine page counts one view from the browser, so crawlers that run no script don't count.
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
});

describe("ViewBeacon", () => {
  it("posts one view when the page opens, and renders nothing", () => {
    const { container, rerender } = render(<ViewBeacon endpoint="/z/own12345/harbor/view" />);
    rerender(<ViewBeacon endpoint="/z/own12345/harbor/view" />);
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/z/own12345/harbor/view", expect.objectContaining({ method: "POST", keepalive: true }));
  });

  it("ignores a failed request", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect(() => render(<ViewBeacon endpoint="/z/own12345/harbor/view" />)).not.toThrow();
    await Promise.resolve();
  });
});
