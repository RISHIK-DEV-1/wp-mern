
import React, { useEffect, useRef, useState } from "react";

import {
  MdClose,
  MdDownload,
  MdChevronLeft,
  MdChevronRight,
} from "react-icons/md";

export default function ImageViewer({
  openRequest,
  onOpenRequestHandled,
}) {
  const [imageViewer, setImageViewer] = useState(null);
  const [viewerScale, setViewerScale] = useState(1);
  const [viewerPosition, setViewerPosition] = useState({
    x: 0,
    y: 0,
  });

  const viewerHistoryActive = useRef(false);
  const lastTouchAt = useRef(0);

  const viewerGesture = useRef({
    initialDistance: 0,
    initialScale: 1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTap: 0,
    wasPinching: false,
    moved: false,
  });

  const resetViewerZoom = () => {
    setViewerScale(1);
    setViewerPosition({ x: 0, y: 0 });
  };

  const closeImageViewer = () => {
    if (viewerHistoryActive.current) {
      window.history.back();
      return;
    }

    setImageViewer(null);
    resetViewerZoom();
  };

  // Open the image requested by MessageList.
  useEffect(() => {
    if (!openRequest) return;

    const { imageGroup, image } = openRequest;

    if (
      !image?.mediaUrl ||
      image.uploadState === "uploading" ||
      ["failed", "cancelled"].includes(image.uploadState) ||
      image.deletedForEveryone
    ) {
      onOpenRequestHandled();
      return;
    }

    const availableImages = imageGroup.filter(
      (item) =>
        item.mediaUrl &&
        item.uploadState !== "uploading" &&
        !["failed", "cancelled"].includes(item.uploadState) &&
        !item.deletedForEveryone
    );

    const selectedIndex = availableImages.findIndex(
      (item) => item._id === image._id
    );

    if (selectedIndex === -1) {
      onOpenRequestHandled();
      return;
    }

    if (!viewerHistoryActive.current) {
      const currentState =
        window.history.state &&
        typeof window.history.state === "object"
          ? window.history.state
          : {};

      window.history.replaceState(
        {
          ...currentState,
          __imageViewerReturn: true,
        },
        ""
      );

      window.history.pushState(
        {
          ...currentState,
          __imageViewer: true,
        },
        ""
      );

      viewerHistoryActive.current = true;
    }

    setImageViewer({
      images: availableImages,
      index: selectedIndex,
    });

    resetViewerZoom();
    onOpenRequestHandled();
  }, [openRequest]);

  // Keyboard controls and body scroll lock.
  useEffect(() => {
    if (!imageViewer) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        closeImageViewer();
      }

      if (e.key === "ArrowLeft") {
        navigateViewer(-1);
      }

      if (e.key === "ArrowRight") {
        navigateViewer(1);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [imageViewer]);

  // Preserve phone Back navigation behavior.
  useEffect(() => {
    const handlePopState = (event) => {
      if (!viewerHistoryActive.current) return;

      if (event.state?.__imageViewerReturn) {
        const {
          __imageViewerReturn,
          ...previousState
        } = event.state;

        window.history.replaceState(previousState, "");
      }

      viewerHistoryActive.current = false;

      setImageViewer(null);
      resetViewerZoom();
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  const navigateViewer = (direction) => {
    setImageViewer((prev) => {
      if (!prev || prev.images.length <= 1) return prev;

      const nextIndex =
        (prev.index + direction + prev.images.length) %
        prev.images.length;

      return {
        ...prev,
        index: nextIndex,
      };
    });

    resetViewerZoom();
    viewerGesture.current.lastTap = 0;
  };

  const getTouchDistance = (touch1, touch2) => {
    const dx = touch2.clientX - touch1.clientX;
    const dy = touch2.clientY - touch1.clientY;

    return Math.sqrt(dx * dx + dy * dy);
  };

  const handleViewerTouchStart = (e) => {
    const gesture = viewerGesture.current;

    if (e.touches.length === 2) {
      gesture.initialDistance = getTouchDistance(
        e.touches[0],
        e.touches[1]
      );

      gesture.initialScale = viewerScale;
      gesture.wasPinching = true;
      gesture.lastTap = 0;
      gesture.moved = true;

      return;
    }

    if (e.touches.length === 1) {
      gesture.startX = e.touches[0].clientX;
      gesture.startY = e.touches[0].clientY;

      gesture.lastX = viewerPosition.x;
      gesture.lastY = viewerPosition.y;

      gesture.moved = false;
    }
  };

  const handleViewerTouchMove = (e) => {
    const gesture = viewerGesture.current;

    if (e.touches.length === 2) {
      e.preventDefault();

      const currentDistance = getTouchDistance(
        e.touches[0],
        e.touches[1]
      );

      if (!gesture.initialDistance) return;

      const nextScale =
        gesture.initialScale *
        (currentDistance / gesture.initialDistance);

      setViewerScale(
        Math.min(4, Math.max(1, nextScale))
      );

      return;
    }

    if (e.touches.length === 1) {
      const deltaX =
        e.touches[0].clientX - gesture.startX;

      const deltaY =
        e.touches[0].clientY - gesture.startY;

      // A movement is not a tap.
      if (
        Math.abs(deltaX) > 10 ||
        Math.abs(deltaY) > 10
      ) {
        gesture.moved = true;
        gesture.lastTap = 0;
      }

      if (viewerScale > 1) {
        e.preventDefault();

        setViewerPosition({
          x: gesture.lastX + deltaX,
          y: gesture.lastY + deltaY,
        });
      }
    }
  };

  const handleViewerTouchEnd = (e) => {
    const gesture = viewerGesture.current;

    lastTouchAt.current = Date.now();

    // Ignore the end of a pinch gesture.
    if (gesture.wasPinching) {
      if (e.touches.length === 0) {
        gesture.wasPinching = false;
        gesture.initialDistance = 0;

        if (viewerScale < 1.05) {
          resetViewerZoom();
        }
      }

      return;
    }

    if (e.changedTouches.length !== 1) return;

    // Do not count a drag as a tap.
    if (gesture.moved) {
      gesture.lastTap = 0;
      return;
    }

    const now = Date.now();

    if (
      gesture.lastTap &&
      now - gesture.lastTap < 450
    ) {
      if (viewerScale > 1) {
        resetViewerZoom();
      } else {
        setViewerScale(2.5);
        setViewerPosition({ x: 0, y: 0 });
      }

      gesture.lastTap = 0;
    } else {
      gesture.lastTap = now;
    }
  };

  // Desktop double-click. Ignore synthetic double-clicks
  // generated by mobile touch interactions.
  const handleViewerDoubleClick = () => {
    if (Date.now() - lastTouchAt.current < 700) {
      return;
    }

    if (viewerScale > 1) {
      resetViewerZoom();
    } else {
      setViewerScale(2.5);
      setViewerPosition({ x: 0, y: 0 });
    }
  };

  if (!imageViewer) return null;

  const currentImage =
    imageViewer.images[imageViewer.index];

  return (
    <div
      className="image-viewer-overlay"
      onClick={closeImageViewer}
    >
      <div
        className="image-viewer-toolbar"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="image-viewer-toolbar-left">
          <button
            type="button"
            className="image-viewer-action"
            onClick={closeImageViewer}
            aria-label="Close image viewer"
          >
            <MdClose />
          </button>

          <span className="image-viewer-count">
            {imageViewer.index + 1} /{" "}
            {imageViewer.images.length}
          </span>
        </div>

        <div className="image-viewer-toolbar-right">
          <a
            className="image-viewer-action"
            href={currentImage.mediaUrl}
            download
            target="_blank"
            rel="noreferrer"
            aria-label="Download image"
            onClick={(e) => e.stopPropagation()}
          >
            <MdDownload />
          </a>
        </div>
      </div>

      <div
        className="image-viewer-stage"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={handleViewerTouchStart}
        onTouchMove={handleViewerTouchMove}
        onTouchEnd={handleViewerTouchEnd}
      >
        <img
          key={currentImage._id}
          src={currentImage.mediaUrl}
          alt="Full-screen shared image"
          className="image-viewer-image"
          draggable={false}
          onDoubleClick={handleViewerDoubleClick}
          style={{
            transform: `translate(${viewerPosition.x}px, ${viewerPosition.y}px) scale(${viewerScale})`,
          }}
        />

        {imageViewer.images.length > 1 && (
          <>
            <button
              type="button"
              className="image-viewer-nav image-viewer-prev"
              onClick={(e) => {
                e.stopPropagation();
                navigateViewer(-1);
              }}
              aria-label="Previous image"
            >
              <MdChevronLeft />
            </button>

            <button
              type="button"
              className="image-viewer-nav image-viewer-next"
              onClick={(e) => {
                e.stopPropagation();
                navigateViewer(1);
              }}
              aria-label="Next image"
            >
              <MdChevronRight />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

