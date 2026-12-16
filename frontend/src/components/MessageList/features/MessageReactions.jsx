
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import EmojiPicker from "emoji-picker-react";
import { MdAddReaction, MdClose } from "react-icons/md";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export default function MessageReactions({
  message,
  currentUserId,
  contacts = [],
  currentUserAvatar = "",
  showQuickBar = false,
  onSendReaction,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState("all");

  const reactions = message?.reactions || [];

    const shouldHide =
    !message ||
    message.deletedForEveryone ||
    (reactions.length === 0 && !showQuickBar);

  const grouped = reactions.reduce((result, reaction) => {
    result[reaction.emoji] = (result[reaction.emoji] || 0) + 1;
    return result;
  }, {});

  const filteredReactions =
    activeFilter === "all"
      ? reactions
      : reactions.filter((reaction) => reaction.emoji === activeFilter);

  const closeOverlays = () => {
    setPickerOpen(false);
    setDetailsOpen(false);
    setActiveFilter("all");
  };

  useEffect(() => {
    if (!pickerOpen && !detailsOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [pickerOpen, detailsOpen]);

  useEffect(() => {
    if (!showQuickBar) {
      setPickerOpen(false);
    }
  }, [showQuickBar]);
 
  if (shouldHide) return null;

  const handleReactionClick = (emoji) => {
    onSendReaction(message._id, emoji);
    setPickerOpen(false);
  };

  const handleOwnReactionClick = (reaction) => {
    const isOwnReaction =
      String(reaction.user?._id || reaction.user) ===
      String(currentUserId);

    if (!isOwnReaction) return;

    // The existing backend toggles off the same emoji.
    onSendReaction(message._id, reaction.emoji);
    setDetailsOpen(false);
    setActiveFilter("all");
  };

  return (
    <>
      {/* REACTION CHIPS */}
      {reactions.length > 0 && (
        <div className="reaction-row">
          {Object.entries(grouped).map(([emoji, count]) => (
            <button
              type="button"
              key={emoji}
              className="reaction-chip"
              onClick={(event) => {
                event.stopPropagation();
                setActiveFilter(emoji);
                setDetailsOpen(true);
              }}
              aria-label={`${count} reactions: ${emoji}`}
            >
              {emoji} {count > 1 ? count : ""}
            </button>
          ))}
        </div>
      )}

      {/* QUICK REACTION BAR */}
      {showQuickBar && (
        <div
          className="reaction-bar"
          onClick={(event) => event.stopPropagation()}
        >
          {QUICK_REACTIONS.map((emoji) => (
            <span
              key={emoji}
              role="button"
              tabIndex={0}
              onClick={() => handleReactionClick(emoji)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  handleReactionClick(emoji);
                }
              }}
            >
              {emoji}
            </span>
          ))}

          <span
            className="plus-btn"
            role="button"
            tabIndex={0}
            onClick={() => setPickerOpen(true)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                setPickerOpen(true);
              }
            }}
          >
            <MdAddReaction />
          </span>
        </div>
      )}

      {/* EMOJI PICKER */}
      {pickerOpen &&
        createPortal(
          <>
            <div
              className="emoji-picker-backdrop"
              onClick={() => setPickerOpen(false)}
            />

            <div
              className="emoji-picker-wrapper"
              onClick={(event) => event.stopPropagation()}
            >
              <EmojiPicker
                theme="dark"
                autoFocusSearch={false}
                height={320}
                width="100%"
                lazyLoadEmojis
                onEmojiClick={(data) => handleReactionClick(data.emoji)}
              />
            </div>
          </>,
          document.body
        )}

      {/* REACTION DETAILS BOTTOM SHEET */}
      {detailsOpen &&
        createPortal(
          <>
            <div
              className="reaction-details-backdrop"
              onClick={closeOverlays}
            />

            <section
              className="reaction-details-sheet"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="reaction-details-handle" />

              <header className="reaction-details-header">
                <strong>Reactions</strong>

                <button
                  type="button"
                  onClick={closeOverlays}
                  aria-label="Close reactions"
                >
                  <MdClose />
                </button>
              </header>

              <div className="reaction-filter-row">
                <button
                  type="button"
                  className={activeFilter === "all" ? "active" : ""}
                  onClick={() => setActiveFilter("all")}
                >
                  All {reactions.length}
                </button>

                {Object.entries(grouped).map(([emoji, count]) => (
                  <button
                    type="button"
                    key={emoji}
                    className={activeFilter === emoji ? "active" : ""}
                    onClick={() => setActiveFilter(emoji)}
                  >
                    {emoji} {count}
                  </button>
                ))}
              </div>

              <div className="reaction-people-list">
                {filteredReactions.map((reaction, index) => {
                  const reactor =
                    reaction.user && typeof reaction.user === "object"
                      ? reaction.user
                      : null;

                  const reactorId = reactor?._id || reaction.user;
                  const isOwnReaction =
                    String(reactorId) === String(currentUserId);

                  const savedContact = contacts.find(
  (contact) => String(contact._id) === String(reactorId)
);

const displayName = isOwnReaction
  ? "You"
  : savedContact
    ? savedContact.contactName?.trim() ||
      savedContact.name ||
      savedContact.email
    : reactor?.email || "Unknown user";

const avatarUrl = isOwnReaction
  ? currentUserAvatar
  : reactor?.avatar;

                  return (
                    <button
                      type="button"
                      key={`${reactorId}-${reaction.emoji}-${index}`}
                      className={`reaction-person ${
                        isOwnReaction ? "own-reaction" : ""
                      }`}
                      onClick={() => handleOwnReactionClick(reaction)}
                      disabled={!isOwnReaction}
                      title={
                        isOwnReaction
                          ? "Tap to remove your reaction"
                          : displayName
                      }
                    >
                      {avatarUrl ? (
  <img
    src={avatarUrl}
    alt={displayName}
    className="reaction-person-avatar"
  />
) : (
  <span className="reaction-person-avatar">
    {(displayName[0] || "?").toUpperCase()}
  </span>
)}

                      <span className="reaction-person-name">
                        {displayName}
                        {isOwnReaction && (
                          <small>Tap to remove</small>
                        )}
                      </span>

                      <span className="reaction-person-emoji">
                        {reaction.emoji}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </>,
          document.body
        )}
    </>
  );
}

