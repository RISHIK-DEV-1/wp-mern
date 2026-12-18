
import React from "react";
import { MdClose, MdImage, MdReply, MdStar } from "react-icons/md";
import MessageReactions from "./MessageReactions";

export default function ImageMessages({
  message,
  imageGroup,
  user,
  contacts,
  animatedStarIds,
  selectedMessages,
  getStatusIcon,
  sendReaction,
  setReplyMessage,
  retryUpload,
  cancelUpload,
  onImageClick,
  onImageTouchStart,
  onImageTouchMove,
  onImageTouchEnd,
}) {
  const isUploadingImage = (image) =>
    image.mediaType === "image" &&
    image.uploadState === "uploading";

  const isRetryableImage = (image) =>
    image.mediaType === "image" &&
    ["failed", "cancelled"].includes(image.uploadState);

  return (
    <>
      {/* GROUPED IMAGE GRID */}
      {message.mediaType === "image" && message.mediaUrl && (
        <div
          className={`message-image-grid ${
            imageGroup.length === 1
              ? "single-image"
              : imageGroup.length === 2
              ? "two-images"
              : imageGroup.length === 3
              ? "three-images"
              : "multiple-images"
          }`}
        >
          {imageGroup.slice(0, 4).map((image, imageIndex) => {
            const hasMoreImages =
              imageGroup.length > 4 && imageIndex === 3;

            return (
              <div
                key={image._id}
                className="message-image-tile"
                onClick={(e) => onImageClick(e, imageGroup, image)}
                onTouchStart={(e) =>
                  onImageTouchStart(e, image)
                }
                onTouchMove={(e) =>
                  onImageTouchMove(e, image)
                }
                onTouchEnd={(e) =>
                  onImageTouchEnd(e, image)
                }
                onContextMenu={(e) => e.preventDefault()}
              >
                <img
                  src={image.mediaUrl}
                  alt="Shared image"
                  className="message-image"
                  loading="lazy"
                  onLoad={(e) => {
                    const grid = e.currentTarget.closest(
                      ".message-image-grid"
                    );

                    const bubble = grid?.closest(
                      ".image-message-bubble"
                    );

                    if (grid && bubble) {
                      bubble.style.width =
                        `${grid.getBoundingClientRect().width}px`;
                    }
                  }}
                />

                {hasMoreImages && (
                  <div className="image-more-overlay">
                    +{imageGroup.length - 4}
                  </div>
                )}

                {/* UPLOAD IN PROGRESS */}
                {isUploadingImage(image) && (
                  <div className="image-upload-overlay">
                    <button
                      type="button"
                      className="image-upload-cancel"
                      onClick={(e) => {
                        e.stopPropagation();
                        cancelUpload?.(image._id);
                      }}
                      aria-label="Cancel image upload"
                    >
                      <span className="image-upload-spinner" />
                      <span className="image-upload-x">
                        <MdClose />
                      </span>
                    </button>
                  </div>
                )}

                {/* RETRY FAILED UPLOAD */}
                {isRetryableImage(image) && (
                  <div className="image-upload-overlay">
                    <button
                      type="button"
                      className="image-upload-retry"
                      onClick={(e) => {
                        e.stopPropagation();
                        retryUpload?.(image._id);
                      }}
                      aria-label="Retry image upload"
                    >
                      Retry
                    </button>
                  </div>
                )}

{/* TIME AND STATUS ON LAST VISIBLE IMAGE */}
{imageIndex === Math.min(imageGroup.length, 4) - 1 && (
  <span className="image-message-time">
    {imageGroup.some((item) =>
      item.starredBy?.some(
        (id) => String(id) === String(user._id)
      )
    ) && (
      <span className="star-wrapper">
        <MdStar className="starred-icon" />

        {imageGroup.some(
          (item) =>
            item.starredBy?.some(
              (id) => String(id) === String(user._id)
            ) &&
            animatedStarIds?.some(
              (id) => String(id) === String(item._id)
            )
        ) && (
          <MdStar className="star-fly" />
        )}
      </span>
    )}

    {new Date(image.createdAt).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    })}

    {!image.uploadState && getStatusIcon(image)}
  </span>
)}

                {/* REPLY TO IMAGE */}
                {imageIndex > 0 && (
                  <button
                    type="button"
                    className="image-tile-reply"
                    onClick={(e) => {
                      e.stopPropagation();
                      setReplyMessage(image);
                    }}
                    aria-label="Reply to image"
                  >
                    <MdReply />
                  </button>
                )}

                {/* IMAGE REACTIONS */}
                {image.reactions?.length > 0 && (
                  <div className="image-tile-reactions">
                    <MessageReactions
                      message={image}
                      currentUserId={user._id}
                      currentUserAvatar={user?.avatar || ""}
                      contacts={contacts}
                      onSendReaction={sendReaction}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* IMAGE CAPTION */}
      {message.mediaType === "image" && message.text?.trim() && (
        <div className="image-message-caption">
          {message.text}
        </div>
      )}
    </>
  );
}

