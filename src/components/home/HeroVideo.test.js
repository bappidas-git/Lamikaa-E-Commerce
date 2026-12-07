// The hero's background film is decoration that moves, so what has to hold is
// small and absolute: it is silent and inline, it moves only when the carousel
// says so, it never shows before it has a frame of its own (the still beneath
// it is the slide until then), and a film that cannot play leaves the still
// alone rather than a black box. And because it moves on its own, the pause
// control has to be there to stop it (WCAG 2.2.2).
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import HeroVideo from "./HeroVideo";
import HeroIndex from "./HeroIndex";

const FILM = "https://res.cloudinary.com/demo/video/upload/sea_turtle.mp4";
const DELIVERED =
  "https://res.cloudinary.com/demo/video/upload/ac_none,q_auto,w_1920,h_1920,c_limit/sea_turtle.mp4";
const FILE = "https://cdn.example.com/hero-loop.mp4";

// jsdom has no media pipeline: play() and pause() are stubbed so the test can
// see what the component asked for.
let play;
let pause;
beforeEach(() => {
  play = jest
    .spyOn(window.HTMLMediaElement.prototype, "play")
    .mockImplementation(() => Promise.resolve());
  pause = jest
    .spyOn(window.HTMLMediaElement.prototype, "pause")
    .mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const video = (container) => container.querySelector("video");

describe("HeroVideo", () => {
  it("is a silent, looping, inline film with no chrome of its own", () => {
    const { container } = render(<HeroVideo src={FILM} size={1920} />);
    const el = video(container);
    expect(el.muted).toBe(true);
    expect(el).toHaveAttribute("loop");
    expect(el).toHaveAttribute("playsinline");
    expect(el).not.toHaveAttribute("controls");
  });

  it("asks Cloudinary for the silent, size-capped cut, and leaves any other link alone", () => {
    const { container, rerender } = render(<HeroVideo src={FILM} size={1920} />);
    expect(video(container)).toHaveAttribute("src", DELIVERED);
    rerender(<HeroVideo src={FILE} size={1920} />);
    expect(video(container)).toHaveAttribute("src", FILE);
  });

  it("loads nothing until it is asked to play, and stops when it is told to", () => {
    const { container, rerender } = render(<HeroVideo src={FILM} size={1920} />);
    expect(video(container)).toHaveAttribute("preload", "none");
    expect(play).not.toHaveBeenCalled();

    rerender(<HeroVideo src={FILM} size={1920} playing />);
    expect(video(container)).toHaveAttribute("preload", "auto");
    expect(play).toHaveBeenCalledTimes(1);

    pause.mockClear();
    rerender(<HeroVideo src={FILM} size={1920} playing={false} />);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it("stays transparent until it has painted a frame of its own", () => {
    const { container } = render(
      <HeroVideo src={FILM} playing className="film" readyClassName="ready" />
    );
    expect(video(container)).toHaveClass("film");
    expect(video(container)).not.toHaveClass("ready");
    fireEvent.playing(video(container));
    expect(video(container)).toHaveClass("ready");
  });

  it("falls back to the upload as pasted, once, and then leaves the still alone", () => {
    const { container } = render(<HeroVideo src={FILM} size={1920} playing />);
    fireEvent.error(video(container));
    expect(video(container)).toHaveAttribute("src", FILM);
    fireEvent.error(video(container));
    expect(video(container)).toBeNull();
  });

  it("leaves at once when a link that was never transformed fails", () => {
    const { container } = render(<HeroVideo src={FILE} playing />);
    fireEvent.error(video(container));
    expect(video(container)).toBeNull();
  });

  it("stands in as its own still, paused on a frame, where there is no picture", () => {
    const { container } = render(<HeroVideo src={FILM} frame readyClassName="ready" />);
    expect(video(container)).toHaveClass("ready");
    expect(video(container)).toHaveAttribute("preload", "metadata");
    expect(play).not.toHaveBeenCalled();
  });

  it("takes a refused autoplay as an answer, not an error — the still stays up", async () => {
    play.mockImplementation(() => Promise.reject(new Error("NotAllowedError")));
    const { container } = render(<HeroVideo src={FILM} playing readyClassName="ready" />);
    await Promise.resolve();
    expect(play).toHaveBeenCalled();
    expect(video(container)).not.toHaveClass("ready");
  });
});

describe("the pause control, for a film", () => {
  const rail = (props) =>
    render(
      <HeroIndex
        index={0}
        total={1}
        names={["Harvest film"]}
        intervalMs={6500}
        onTogglePause={() => {}}
        {...props}
      />
    );

  it("is offered for a film even on a single slide that never advances", () => {
    rail({ filmOn: true });
    expect(screen.getByRole("button", { name: "Pause the video" })).toBeInTheDocument();
  });

  it("is named for the carousel while the carousel advances, and stops the film with it", () => {
    rail({ total: 3, names: ["a", "b", "c"], autoplayOn: true, filmOn: true });
    expect(screen.getByRole("button", { name: "Pause the carousel" })).toBeInTheDocument();
  });

  it("offers to play again once paused", () => {
    rail({ filmOn: true, userPaused: true });
    expect(screen.getByRole("button", { name: "Play the video" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("is not drawn when nothing moves", () => {
    rail({});
    expect(screen.queryByRole("button", { name: /pause|play/i })).toBeNull();
  });
});
