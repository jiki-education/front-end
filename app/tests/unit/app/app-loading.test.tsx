import { StrictMode } from "react";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import Loading from "@/app/(app)/loading";
import { hasClientNavigationStarted } from "@/lib/clientNavigation";

jest.mock("@/lib/clientNavigation");
jest.mock("@/components/ui/LoadingJiki", () => ({
  __esModule: true,
  default: ({ delayed }: { delayed?: boolean }) => <div>{delayed ? "held back" : "at once"}</div>
}));

const mockStarted = hasClientNavigationStarted as jest.MockedFunction<typeof hasClientNavigationStarted>;

describe("app loading screen", () => {
  it("shows at once on arrival", () => {
    mockStarted.mockReturnValue(false);

    render(
      <StrictMode>
        <Loading />
      </StrictMode>
    );

    expect(screen.getByText("at once")).toBeInTheDocument();
  });

  it("is held back on a client-side navigation", () => {
    mockStarted.mockReturnValue(true);

    render(<Loading />);

    expect(screen.getByText("held back")).toBeInTheDocument();
  });

  it("decides again each time it mounts", () => {
    mockStarted.mockReturnValue(false);
    const { unmount } = render(<Loading />);
    unmount();

    mockStarted.mockReturnValue(true);
    render(<Loading />);

    expect(screen.getByText("held back")).toBeInTheDocument();
  });

  it("stays on show if a navigation starts while it is already showing", () => {
    mockStarted.mockReturnValue(false);
    const { rerender } = render(<Loading />);

    mockStarted.mockReturnValue(true);
    rerender(<Loading />);

    expect(screen.getByText("at once")).toBeInTheDocument();
  });

  it("matches the server's render when the page hydrates", () => {
    mockStarted.mockReturnValue(false);
    const container = document.createElement("div");
    container.innerHTML = renderToString(<Loading />);
    const onRecoverableError = jest.fn();

    render(<Loading />, { container, hydrate: true, onRecoverableError });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container).toHaveTextContent("at once");
  });
});
