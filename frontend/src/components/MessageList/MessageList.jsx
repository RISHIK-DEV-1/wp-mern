import { useLocation, useNavigate } from "react-router-dom";
import React, {
  useEffect,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  MdReply,
  MdDone,
  MdDoneAll,
  MdBlock,
  MdImage,
  MdClose,
} from "react-icons/md";
import MessageReactions from "./features/MessageReactions";
import { MdStar } from "react-icons/md";
import API from "../../utils/axios";
import socket from "../../utils/socket";
import { MdKeyboardDoubleArrowDown } from "react-icons/md";
import { AuthContext } from "../../context/AuthContext";
import ImageViewer from "./features/ImageViewer";
import "./MessageList.css";

export default function MessageList({
  selectedUser,
  messages,
  setMessages,
  setReplyMessage,
  selectedMessages,
  setSelectedMessages,
  animatedStarIds,
  jumpToMessageId,
  retryUpload,
  cancelUpload,
}) {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const [contacts, setContacts] = useState([]);

useEffect(() => {
  if (!user?._id) return;

  let isActive = true;

  const fetchContacts = async () => {
    try {
      const { data } = await API.get(`/contacts/${user._id}`);

      if (isActive) {
        setContacts(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error("Failed to fetch contacts:", error.message);

      if (isActive) {
        setContacts([]);
      }
    }
  };

  fetchContacts();

  return () => {
    isActive = false;
  };
}, [user?._id]);
const location = useLocation();

const hasJumped = useRef(false);
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);

const isInitialLoad = useRef(true);


const [showScrollButton, setShowScrollButton] =
  useState(false);
  const [floatingDate, setFloatingDate] =
  useState("");

const [showFloatingDate, setShowFloatingDate] =
  useState(false);

const floatingDateTimer = useRef(null);
  const messageRefs = useRef({});
  const [unreadCount, setUnreadCount] =
  useState(0);
const [loading, setLoading] = useState(false);
const [firstUnreadMessageId, setFirstUnreadMessageId] =
  useState(null);

const unreadDividerRef = useRef(null);
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const touchEndX = useRef(0);
  const longPressTimer = useRef(null);
  const suppressImageClick = useRef(false);
  const suppressNextClick = useRef(false);
  const longPressClickTimer = useRef(null);
  const [swipingId, setSwipingId] = useState(null);
  const [swipeDistance, setSwipeDistance] = useState(0);
  const [selectedMessageId, setSelectedMessageId] =
  useState(null);
  /* ================= IMAGE VIEWER REQUEST ================= */

const [imageViewerRequest, setImageViewerRequest] =
  useState(null);
  /* ================= FETCH ================= */

  const fetchMessages = async () => {
  if (!selectedUser) return;

  setLoading(true);

  try {
    const { data } = await API.get(
      `/messages/${user._id}/${selectedUser._id}`
    );

    setMessages(data.messages);

    setUnreadCount(data.unreadCount);

    setFirstUnreadMessageId(
      data.firstUnreadMessageId
    );
  } catch (error) {
    console.error(
      "Failed to fetch messages:",
      error.message
    );
  } finally {
    setLoading(false);
  }
};

  useEffect(() => {
    fetchMessages();
  }, [selectedUser]);
  useEffect(() => {
  if (selectedMessages.length !== 1) {
    setSelectedMessageId(null);
  }
}, [selectedMessages]);
  /* ================= SOCKET ================= */

  useEffect(() => {
    const handleUpdate = (message) => {
      const senderId = String(message.sender);
      const receiverId = String(message.receiver);
      const selectedId = String(selectedUser?._id);

      if (senderId === selectedId || receiverId === selectedId) {
        setMessages((prev) => {
          const exists = prev.some((m) => m._id === message._id);

          if (exists) {
            return prev.map((m) =>
              m._id === message._id ? message : m
            );
          }

          return [...prev, message];
        });
      }
    };

    socket.on("receiveMessage", handleUpdate);
    socket.on("messageStatusUpdated", handleUpdate);
    socket.on("messageReactionUpdated", handleUpdate);

    return () => {
      socket.off("receiveMessage", handleUpdate);
      socket.off("messageStatusUpdated", handleUpdate);
      socket.off("messageReactionUpdated", handleUpdate);
    };
  }, [selectedUser, setMessages]);

  /* ================= MARK CONVERSATION READ ================= */

useEffect(() => {
  if (!selectedUser) return;

  const markConversationRead = async () => {
    try {
      await API.put(
        "/messages/read-conversation",
        {
          senderId: selectedUser._id,
          receiverId: user._id,
        }
      );

      setMessages((prev) =>
        prev.map((msg) =>
          String(msg.sender) ===
          String(selectedUser._id)
            ? {
                ...msg,
                status: "read",
              }
            : msg
        )
      );

      socket.emit(
        "conversationRead",
        {
          senderId: selectedUser._id,
          receiverId: user._id,
        }
      );
    } catch (err) {
      console.log(err);
    }
  };

  markConversationRead();
}, [selectedUser]);

  /* ================= AUTO SCROLL ================= */
   useEffect(() => {
  isInitialLoad.current = true;
}, [selectedUser]);

   useEffect(() => {
  const container =
    messagesContainerRef.current;

  if (!container) return;

  const handleScroll = () => {
  const distance =
    container.scrollHeight -
    container.scrollTop -
    container.clientHeight;

  setShowScrollButton(distance > 80);

  // Find first visible date
  const separators =
    container.querySelectorAll(".date-separator");

  let visibleSeparator = null;

  for (const separator of separators) {
    const rect =
      separator.getBoundingClientRect();

    const containerRect =
      container.getBoundingClientRect();

    if (rect.top >= containerRect.top - 5) {
      visibleSeparator = separator;
      setFloatingDate(
        separator.dataset.date
      );
      break;
    }
  }

  // Detect beginning of a new scroll movement
  if (
    floatingDateTimer.current === null ||
    typeof floatingDateTimer.current !== "object"
  ) {
    floatingDateTimer.current = {
      timer: null,
      startScrollTop: container.scrollTop,
      startDate: visibleSeparator
        ?.dataset.date || "",
    };
  }

  const startScrollTop =
    floatingDateTimer.current.startScrollTop;

  const startDate =
    floatingDateTimer.current.startDate;

  const scrollDistance =
    Math.abs(
      container.scrollTop -
      startScrollTop
    );

  const halfScreen =
    container.clientHeight / 2;

  // Check whether a different date separator
  // has appeared during this movement
  const dateChanged =
    visibleSeparator &&
    visibleSeparator.dataset.date !==
      startDate;

  if (
    scrollDistance >= halfScreen ||
    dateChanged
  ) {
    setShowFloatingDate(true);

    clearTimeout(
      floatingDateTimer.current.timer
    );

    floatingDateTimer.current.timer =
      setTimeout(() => {
        setShowFloatingDate(false);

        floatingDateTimer.current = {
          timer: null,
          startScrollTop:
            container.scrollTop,
          startDate:
            visibleSeparator
              ?.dataset.date || "",
        };
      }, 700);
  } else {
    setShowFloatingDate(false);
  }
};

  container.addEventListener(
    "scroll",
    handleScroll
  );

  return () => {
  container.removeEventListener(
    "scroll",
    handleScroll
  );

};
}, [selectedUser]);

   useLayoutEffect(() => {
  const container = messagesContainerRef.current;

  if (!container) return;

  // Don't auto-scroll if we're jumping from Starred
  if (
    jumpToMessageId &&
    isInitialLoad.current
  ) {
    isInitialLoad.current = false;
    return;
  }

  if (
    isInitialLoad.current &&
    messages.length > 0
  ) {
  isInitialLoad.current = false;

  requestAnimationFrame(() => {

    if (
  unreadCount > 0 &&
  firstUnreadMessageId
) {
  const firstUnreadIndex =
    messages.findIndex(
      (m) =>
        m._id ===
        firstUnreadMessageId
    );

  const targetIndex =
    Math.max(
      firstUnreadIndex - 3,
      0
    );

  const targetMessage =
    messages[targetIndex];

  if (
    targetMessage &&
    messageRefs.current[
      targetMessage._id
    ]
  ) {
    messageRefs.current[
      targetMessage._id
    ].scrollIntoView({
      block: "start",
    });
  }
} else {
  container.scrollTop =
    container.scrollHeight;
}

  });

  return;
}

  // Only auto jump if already near bottom
  const distanceFromBottom =
    container.scrollHeight -
    container.scrollTop -
    container.clientHeight;

  if (distanceFromBottom < 120) {
    container.scrollTop =
      container.scrollHeight;
  }
}, [messages]);

useEffect(() => {
  if (!jumpToMessageId) return;

  const tryJump = () => {
    const row =
      messageRefs.current[jumpToMessageId]
        ?.closest(".message-row");

    if (!row) {
      requestAnimationFrame(tryJump);
      return;
    }

    row.scrollIntoView({
  block: "center",
  behavior: "auto",
});

row.classList.add("highlight-message");

setTimeout(() => {
  row.classList.remove("highlight-message");

  navigate(location.pathname, {
    replace: true,
    state: {},
  });
}, 2000);
  };

  tryJump();
}, [jumpToMessageId, messages]);




  /* ================= STATUS ICON ================= */

  const getStatusIcon = (message) => {
  if (String(message.sender) !== String(user._id)) return null;

  switch (message.status) {
    case "sending":
      return (
        <span className="msg-status-icon">
          ⏰
        </span>
      );

    case "sent":
      return (
        <MdDone className="msg-status-icon" />
      );

    case "delivered":
      return (
        <MdDoneAll className="msg-status-icon" />
      );

    case "read":
      return (
        <MdDoneAll
          className="msg-status-icon read"
        />
      );

    default:
      return (
        <MdDone className="msg-status-icon" />
      );
  }
};

/* ================= IMAGE UPLOAD STATUS ================= */

const isUploadingImage = (message) =>
  message.mediaType === "image" &&
  message.uploadState === "uploading";

const isRetryableImage = (message) =>
  message.mediaType === "image" &&
  ["failed", "cancelled"].includes(message.uploadState);

  /* ================= REPLY JUMP ================= */

  const scrollToMessage = (messageId) => {
  const targetMessage = messages.find(
    (m) => m._id === messageId
  );

  if (
    !targetMessage ||
    targetMessage.deletedForEveryone
  ) {
    return;
  }

  const bubble = messageRefs.current[messageId];

if (!bubble) return;

const row = bubble.closest(".message-row");

if (!row) return;

row.scrollIntoView({
  behavior: "auto",
  block: "center",
});

row.classList.add("highlight-message");

setTimeout(() => {
  row.classList.remove("highlight-message");
}, 2000);
};

  /* ================= REACTIONS ================= */

  const sendReaction = (messageId, emoji) => {
  // Exit message selection mode.
  setSelectedMessages([]);
  setSelectedMessageId(null);

  socket.emit("reactMessage", {
    messageId,
    userId: user._id,
    emoji,
  });
};


/* ================= MESSAGE SELECTION ================= */

const toggleMessageSelection = (messageId) => {
  setSelectedMessages((prev) => {
    if (prev.includes(messageId)) {
      return prev.filter((id) => id !== messageId);
    }

    return [...prev, messageId];
  });
};
  /* ================= SWIPE ================= */

  const handleTouchStart = (e, message) => {
  // A new touch means any previous suppressed click is no longer relevant.
  if (suppressNextClick.current) {
    suppressNextClick.current = false;
    clearTimeout(longPressClickTimer.current);
  }

  touchStartX.current = e.changedTouches[0].clientX;
  touchStartY.current = e.changedTouches[0].clientY;

  clearTimeout(longPressTimer.current);

  // While selection mode is active, a normal tap selects/deselects.
  // Don't start another long-press timer.
  if (selectedMessages.length > 0) return;

  longPressTimer.current = setTimeout(() => {
    setSelectedMessages((prev) => {
      if (prev.includes(message._id)) {
        return prev;
      }

      return [...prev, message._id];
    });

    setSelectedMessageId(message._id);

    // Prevent the click generated after this long-press
    // from toggling the same message again.
    suppressNextClick.current = true;

    clearTimeout(longPressClickTimer.current);

    longPressClickTimer.current = setTimeout(() => {
      suppressNextClick.current = false;
    }, 700);
  }, 280);
};

  const handleTouchMove = (e, message) => {
    clearTimeout(longPressTimer.current);

    const distance = e.changedTouches[0].clientX - touchStartX.current;

    if (distance > 0) {
      setSwipingId(message._id);
      setSwipeDistance(Math.min(distance, 100));
    }
  };

  const handleTouchEnd = (e, message) => {
    clearTimeout(longPressTimer.current);

    touchEndX.current = e.changedTouches[0].clientX;

    const deltaX =
  touchEndX.current -
  touchStartX.current;

const deltaY = Math.abs(
  e.changedTouches[0].clientY -
  touchStartY.current
);

if (
  deltaX > 95 &&
  deltaY < 30 &&
   !message.deletedForEveryone
) {
  setReplyMessage(message);
}

    setSwipingId(null);
    setSwipeDistance(0);
  };
  const getDateLabel = (date) => {
  const msgDate = new Date(date);

  const today = new Date();
  const yesterday = new Date();

  yesterday.setDate(today.getDate() - 1);

  const isToday =
    msgDate.toDateString() ===
    today.toDateString();

  const isYesterday =
    msgDate.toDateString() ===
    yesterday.toDateString();

  if (isToday) return "Today";

  if (isYesterday) return "Yesterday";

  return msgDate.toLocaleDateString([], {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};
  const jumpToBottom = () => {
  const container =
    messagesContainerRef.current;

  if (!container) return;

  container.scrollTop =
    container.scrollHeight;
};

/* ================= IMAGE VIEWER REQUEST ================= */

const openImageViewer = (imageGroup, image) => {
  setImageViewerRequest({
    imageGroup,
    image,
  });
};
  return (
    <div
  className="messages"
  ref={messagesContainerRef}
>
{loading && (
  <div className="message-list-loading">
    <div className="message-loading-spinner"></div>
  </div>
)}
   <div
  className={`floating-date-pill ${
    showFloatingDate ? "show" : ""
  }`}
>
  {floatingDate}
</div>

      {messages.map((message, index) => {
  // Collect images belonging to the same upload group
  const imageGroup =
    message.mediaType === "image" && message.mediaGroupId
      ? messages.filter(
          (item) =>
            item.mediaType === "image" &&
            item.mediaGroupId === message.mediaGroupId
        )
      : [message];

  // Render the complete group only once
  const firstGroupIndex = messages.findIndex(
    (item) => item._id === imageGroup[0]?._id
  );

  if (
    imageGroup.length > 1 &&
    index !== firstGroupIndex
  ) {
    return null;
  }
  const previousMessage =
    messages[index - 1];

  const showUnreadDivider =
  unreadCount > 0 &&
  message._id ===
    firstUnreadMessageId;
  const showDateSeparator =
    !previousMessage ||
    new Date(
      previousMessage.createdAt
    ).toDateString() !==
      new Date(
        message.createdAt
      ).toDateString();


  return (
    <React.Fragment
      key={message._id}
    >
{showUnreadDivider && (
  <div
    ref={unreadDividerRef}
    className="unread-separator"
  >
    <span>
      {unreadCount} unread message
      {unreadCount > 1 ? "s" : ""}
    </span>
  </div>
)}

{showDateSeparator && (
  <div
  className="date-separator"
  data-date={getDateLabel(
    message.createdAt
  )}
>
    <span>
      {getDateLabel(
        message.createdAt
      )}
    </span>
  </div>
)}
  <div
    className={`message-row ${
      String(message.sender) ===
      String(user._id)
        ? "sent-row"
        : "received-row"

  } ${
      selectedMessages.includes(message._id)
      ? "message-row-active"
      : ""
  }`}
  onClick={() => {
  if (suppressNextClick.current) {
    suppressNextClick.current = false;
    clearTimeout(longPressClickTimer.current);
    return;
  }

  if (selectedMessages.length > 0) {
    toggleMessageSelection(message._id);
  }
}}
    onTouchStart={(e) =>
      handleTouchStart(
        e,
        message
      )
    }
    onTouchMove={(e) =>
      handleTouchMove(
        e,
        message
      )
    }
    onTouchEnd={(e) =>
      handleTouchEnd(
        e,
        message
      )
    }
    onContextMenu={(e) =>
      e.preventDefault()
    }
  >
    <div
      ref={(el) =>
        (messageRefs.current[
          message._id
        ] = el)
      }
      className={`message ${
  swipingId === message._id
    ? "swiping"
    : ""
} ${
  String(message.sender) === String(user._id)
    ? "sent"
    : "received"
} ${
  message.mediaType === "image" && message.mediaUrl
    ? "image-message-bubble"
    : ""
}`}
      style={{
        transform:
          swipingId ===
          message._id
            ? `translateX(${swipeDistance}px)`
            : "translateX(0)",
      }}
      onMouseLeave={() =>
        setSelectedMessageId(null)
      }
    >

          {/* SWIPE ARROW */}
          {swipingId === message._id && (
            <div
              className="swipe-arrow"
              style={{
                opacity: swipeDistance / 60,
              }}
            >
              ↰
            </div>
          )}

          {/* REPLY BUTTON */}
          <button
            className="reply-btn"
            onClick={() => setReplyMessage(message)}
          >
            <MdReply />
          </button>

{/* REPLY PREVIEW */}

{message.replyTo && !message.deletedForEveryone && (
  <div
    className={`reply-preview ${
      message.replyTo?.mediaType === "image"
        ? "reply-preview-image"
        : ""
    }`}
    onClick={() =>
      scrollToMessage(message.replyTo?._id)
    }
  >
    <div className="reply-preview-content">
      <div className="reply-author">
        {String(message.replyTo?.sender) === String(user._id)
          ? "You"
          : selectedUser?.name}
      </div>

      {message.replyTo?.deletedForEveryone ? (
        <div className="reply-preview-text">
          Deleted message
        </div>
      ) : message.replyTo?.mediaType === "image" ? (
        <div className="reply-preview-media">
          {Number(message.replyTo?.mediaGroupCount || 1) > 1 ? (
            <>
              <MdImage className="reply-preview-image-icon" />

              <span className="reply-preview-text">
                {message.replyTo.mediaGroupCount} Photos
              </span>
            </>
          ) : (
            <>
              <MdImage className="reply-preview-image-icon" />

              <span className="reply-preview-text">
                {message.replyTo?.text?.trim() || "Photo"}
              </span>
            </>
          )}
        </div>
      ) : (
        <div className="reply-preview-text">
          {message.replyTo?.text}
        </div>
      )}
    </div>

    {/* Show thumbnail only for a single image */}
    {message.replyTo?.mediaType === "image" &&
      Number(message.replyTo?.mediaGroupCount || 1) === 1 &&
      message.replyTo?.mediaUrl &&
      !message.replyTo?.deletedForEveryone && (
        <img
          src={message.replyTo.mediaUrl}
          alt="Replied image"
          className="reply-preview-thumbnail"
        />
      )}
  </div>
)}

{/* MESSAGE CONTENT */}
{message.deletedForEveryone ? (
  <div className="message-content deleted-message">
    <MdBlock className="deleted-icon" />
    {String(message.sender) === String(user._id)
      ? "You deleted this message"
      : "This message was deleted"}
  </div>
) : (
  <>
    {/* GROUPED IMAGE MESSAGES */}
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
              onClick={(e) => {
  e.stopPropagation();

  if (suppressNextClick.current) {
    suppressNextClick.current = false;
    clearTimeout(longPressClickTimer.current);
    return;
  }
  if (suppressImageClick.current) {
    suppressImageClick.current = false;
    return;
  }

  if (selectedMessages.length > 0) {
  toggleMessageSelection(message._id);
  return;
}

  openImageViewer(imageGroup, image);
}}
              onTouchStart={(e) => {
                e.stopPropagation();
                handleTouchStart(e, image);
              }}
              onTouchMove={(e) => {
                e.stopPropagation();
                handleTouchMove(e, image);
              }}
              onTouchEnd={(e) => {
  e.stopPropagation();

  const deltaX =
    e.changedTouches[0].clientX -
    touchStartX.current;

  if (deltaX > 30) {
    suppressImageClick.current = true;

    setTimeout(() => {
      suppressImageClick.current = false;
    }, 400);
  }

  handleTouchEnd(e, image);
}}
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

              {imageIndex === Math.min(imageGroup.length, 4) - 1 && (
                <span className="image-message-time">
                  {image.starredBy?.includes(user._id) && (
                    <span className="star-wrapper">
                      <MdStar className="starred-icon" />

                      {animatedStarIds?.includes(image._id) && (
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

    {/* NORMAL TEXT MESSAGE */}
    {message.mediaType !== "image" && message.text && (
      <div className="message-content">
        {message.text}
      </div>
    )}
  </>
)}

<MessageReactions
  message={message}
  currentUserId={user._id}
  currentUserAvatar={user?.avatar || ""}
  contacts={contacts}
  showQuickBar={selectedMessageId === message._id}
  onSendReaction={sendReaction}
/>
          {/* TIME */}

{!(message.mediaType === "image" && message.mediaUrl) && (
  <span className="message-time">
    {message.starredBy?.includes(user._id) && (
      <span className="star-wrapper">
        <MdStar className="starred-icon" />

        {animatedStarIds?.includes(message._id) && (
          <MdStar className="star-fly" />
        )}
      </span>
    )}

    {new Date(message.createdAt).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    })}

    {getStatusIcon(message)}
  </span>

  )}



</div>
</div>
</React.Fragment>
);
})}
{/* ================= FULL-SCREEN IMAGE VIEWER ================= */}

<ImageViewer
  openRequest={imageViewerRequest}
  onOpenRequestHandled={() =>
    setImageViewerRequest(null)
  }
/>
  {showScrollButton && (
  <button
    className="scroll-bottom-btn"
    onClick={jumpToBottom}
  >
    <MdKeyboardDoubleArrowDown />
  </button>
)}
<div ref={messagesEndRef} />
</div>
);
}
