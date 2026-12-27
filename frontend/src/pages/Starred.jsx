
import React, {
  useContext,
  useEffect,
  useMemo,
  useState,
  useRef,
} from "react";

import {
  MdArrowBack,
  MdDone,
  MdDoneAll,
  MdBlock,
  MdStar,
  MdDelete,
  MdChevronRight,
} from "react-icons/md";

import { useNavigate } from "react-router-dom";

import API from "../utils/axios";
import { AuthContext } from "../context/AuthContext";

import ImageMessages from "../components/MessageList/features/ImageMessages";
import ImageViewer from "../components/MessageList/features/ImageViewer";
import PollMessage from "../components/MessageList/features/PollMessage";
import PollDetails from "../components/MessageList/features/PollDetails";
import "../components/MessageList/MessageList.css";
import "./Starred.css";

export default function Starred() {
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);

  const [messages, setMessages] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [pressedMessageId, setPressedMessageId] =
    useState(null);

  const [selectedMessages, setSelectedMessages] =
    useState([]);

  const [imageViewerRequest, setImageViewerRequest] =
    useState(null);
  const [selectedPollMessage, setSelectedPollMessage] = useState(null);
  const longPressTimer = useRef(null);
  const longPressTriggered = useRef(false);
  useEffect(() => {
    if (!user?._id) return;

    fetchStarredMessages();
    fetchContacts();

    return () => {
      clearTimeout(longPressTimer.current);
    };
  }, [user?._id]);

  const fetchStarredMessages = async () => {
    try {
      const { data } = await API.get(
        `/messages/starred/${user._id}`
      );

      setMessages(Array.isArray(data) ? data : []);
    } catch (err) {
      console.log(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchContacts = async () => {
    try {
      const { data } = await API.get(
        `/contacts/${user._id}`
      );

      setContacts(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Fetch Contacts Error:", error);
      setContacts([]);
    }
  };

  const getDisplayName = (chatUser) => {
    if (!chatUser) return "";

    if (
      String(chatUser._id) === String(user._id)
    ) {
      return "You";
    }

    const contact = contacts.find(
      (item) =>
        String(item._id) === String(chatUser._id)
    );

    if (contact) {
      return (
        contact.contactName?.trim() ||
        chatUser.email ||
        ""
      );
    }

    return chatUser.email || "";
  };

  const isContact = (userId) => {
    return contacts.some(
      (contact) =>
        String(contact._id) === String(userId)
    );
  };

  const isStarredByMe = (message) => {
    return message.starredBy?.some(
      (id) => String(id) === String(user._id)
    );
  };

  /*
   * Build the display list:
   * - Text messages remain individual items.
   * - Images from the same group become one item.
   * - Only groups containing at least one starred image appear.
   */
  const displayMessages = useMemo(() => {
    const starredMessages = messages.filter(
      isStarredByMe
    );

    const displayedGroups = new Set();

    return starredMessages
      .map((message) => {
        if (
          message.mediaType !== "image" ||
          !message.mediaGroupId
        ) {
          return {
            key: message._id,
            message,
            imageGroup: [message],
            selectionIds: [message._id],
          };
        }

        const groupId = message.mediaGroupId;

        if (displayedGroups.has(groupId)) {
          return null;
        }

        displayedGroups.add(groupId);

        const imageGroup = messages
          .filter(
            (item) =>
              item.mediaType === "image" &&
              item.mediaGroupId === groupId
          )
          .sort(
            (a, b) =>
              (a.mediaGroupIndex || 0) -
              (b.mediaGroupIndex || 0)
          );

        const starredGroup = starredMessages.filter(
          (item) =>
            item.mediaType === "image" &&
            item.mediaGroupId === groupId
        );

        return {
          key: `image-group-${groupId}`,
          message,
          imageGroup,
          selectionIds: starredGroup.map(
            (item) => item._id
          ),
        };
      })
      .filter(Boolean);
  }, [messages, user?._id]);

  const toggleSelection = (id) => {
    setSelectedMessages((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }

      return [...prev, id];
    });
  };

  // Toggle all starred images represented by one group row.
  const toggleGroupSelection = (ids) => {
    setSelectedMessages((prev) => {
      const allSelected = ids.every((id) =>
        prev.includes(id)
      );

      if (allSelected) {
        return prev.filter((id) => !ids.includes(id));
      }

      return [
        ...prev,
        ...ids.filter((id) => !prev.includes(id)),
      ];
    });
  };

const handleLongPress = (item) => {
  clearTimeout(longPressTimer.current);

  longPressTriggered.current = false;

  // Match MessageList: don't start another long press
  // while selection mode is already active.
  if (selectedMessages.length > 0) return;

  longPressTimer.current = setTimeout(() => {
    longPressTriggered.current = true;

    setSelectedMessages((prev) => [
      ...prev,
      ...item.selectionIds.filter(
        (id) => !prev.includes(id)
      ),
    ]);
  }, 280);
};

  const cancelLongPress = () => {
    clearTimeout(longPressTimer.current);
  };

  const formatHeaderDate = (date) => {
    return new Date(date).toLocaleDateString(
      "en-GB",
      {
        day: "numeric",
        month: "short",
        year: "numeric",
      }
    );
  };

  const formatTime = (date) => {
    return new Date(date).toLocaleTimeString(
      [],
      {
        hour: "2-digit",
        minute: "2-digit",
      }
    );
  };

  const getStatusIcon = (message) => {
    if (
      String(message.sender?._id) !==
      String(user._id)
    ) {
      return null;
    }

    switch (message.status) {
      case "sent":
        return <MdDone className="msg-status-icon" />;

      case "delivered":
        return (
          <MdDoneAll className="msg-status-icon" />
        );

      case "read":
        return (
          <MdDoneAll className="msg-status-icon read" />
        );

      default:
        return <MdDone className="msg-status-icon" />;
    }
  };

  const unstarSelected = async () => {
    try {
      await Promise.all(
        selectedMessages.map((id) =>
          API.post(`/messages/star/${id}`, {
            userId: user._id,
          })
        )
      );

      setMessages((prev) =>
        prev.filter(
          (message) =>
            !selectedMessages.includes(message._id)
        )
      );

      setSelectedMessages([]);
    } catch (err) {
      console.log(err);
    }
  };

  const openConversation = (message) => {
    const isMine =
      String(message.sender._id) === String(user._id);

    const otherUser = isMine
      ? message.receiver
      : message.sender;

    const selectedChatUser = {
      ...otherUser,
      contactName: getDisplayName(otherUser),
    };

    if (isContact(otherUser._id)) {
      selectedChatUser.isContact = true;
    }

    localStorage.setItem(
      "selectedChat",
      JSON.stringify(selectedChatUser)
    );

    setPressedMessageId(message._id);

    setTimeout(() => {
      navigate("/chat", {
        replace: true,
        state: {
          jumpToMessageId: message._id,
        },
      });
    }, 170);
  };

  const openStarredImage = (event, imageGroup, image) => {
  if (longPressTriggered.current) {
    longPressTriggered.current = false;
    event.stopPropagation();
    return;
  }

  event.stopPropagation();

  if (selectedMessages.length > 0) {
      if (isStarredByMe(image)) {
        toggleSelection(image._id);
      }

      return;
    }

    setImageViewerRequest({
      imageGroup,
      image,
    });
  };

  if (loading) {
    return (
      <div className="starred-screen">
        <div className="starred-loading">
          <span className="starred-spinner" />
        </div>
      </div>
    );
  }

  if (!displayMessages.length) {
    return (
      <div className="starred-screen">
        <div className="starred-header">
          <button
            className="starred-back"
            onClick={() => navigate(-1)}
          >
            <MdArrowBack />
          </button>

          <h3>Starred messages</h3>
        </div>

        <div className="starred-empty">
          No starred messages
        </div>
      </div>
    );
  }

  return (
    <div className="starred-screen">
      {selectedMessages.length === 0 ? (
        <div className="starred-header">
          <button
            className="starred-back"
            onClick={() => navigate(-1)}
          >
            <MdArrowBack />
          </button>

          <h3>Starred messages</h3>
        </div>
      ) : (
        <div className="starred-header selection">
          <button
            className="starred-back"
            onClick={() => setSelectedMessages([])}
          >
            <MdArrowBack />
          </button>

          <span>{selectedMessages.length}</span>

          <div className="selection-actions">
            <button onClick={unstarSelected}>
              <MdStar />
            </button>

            <button>
              <MdDelete />
            </button>
          </div>
        </div>
      )}

      <div className="starred-list">
        {displayMessages.map((item) => {
          const { message, imageGroup, selectionIds } =
            item;

          const isMine =
            String(message.sender._id) ===
            String(user._id);

          const selected = selectionIds.some((id) =>
            selectedMessages.includes(id)
          );

          const isImage =
            message.mediaType === "image";
          const isPoll = message.mediaType === "poll";
          return (
            <div
              key={item.key}
              className="starred-item"
            >
              <div className="starred-conversation">
                <div className="starred-avatar">
                  {message.sender.avatar ? (
                    <img
                      src={message.sender.avatar}
                      alt=""
                    />
                  ) : (
                    getDisplayName(message.sender)
                      ?.charAt(0)
                      .toUpperCase()
                  )}
                </div>

                <div className="starred-info">
                  <div className="starred-users">
                    <span>
                      {getDisplayName(message.sender)}
                    </span>

                    <span className="arrow">
                      <MdChevronRight />
                    </span>

                    <span>
                      {getDisplayName(message.receiver)}
                    </span>
                  </div>
                </div>

                <small>
                  {formatHeaderDate(message.createdAt)}
                </small>
              </div>

              <div
                className={`message-row received-row
                  ${selected ? "message-row-active" : ""}
                  ${
                    pressedMessageId === message._id
                      ? "pressed-highlight"
                      : ""
                  }`}
                onClick={() => {
  if (longPressTriggered.current) {
    longPressTriggered.current = false;
    return;
  }

  if (selectedMessages.length > 0) {
    toggleGroupSelection(selectionIds);
    return;
  }

  openConversation(message);
}}
                onTouchStart={() => handleLongPress(item)}
                onTouchMove={cancelLongPress}
                onTouchEnd={cancelLongPress}
                onTouchCancel={cancelLongPress}
                onContextMenu={(event) =>
                  event.preventDefault()
                }
              >
                <div
                  className={`message ${
                    isMine ? "sent" : "received"
                  } ${isImage ? "image-message-bubble" : ""}`}
                >
                  {message.replyTo &&
                    !message.deletedForEveryone && (
                      <div className="reply-preview">
                        <div className="reply-author">
                          {String(
                            message.replyTo?.sender?._id ||
                              message.replyTo?.sender
                          ) === String(user._id)
                            ? "You"
                            : getDisplayName(message.sender)}
                        </div>

                        <div className="reply-preview-text">
                         {message.replyTo?.text ||
  (message.replyTo?.mediaType === "image"
    ? "Photo"
    : message.replyTo?.mediaType === "poll"
      ? "Poll"
      : "")}
                        </div>
                      </div>
                    )}

                  {message.forwarded && (
                    <div className="forwarded-label">
                      Forwarded
                    </div>
                  )}

                  {message.deletedForEveryone ? (
                    <div className="message-content deleted-message">
                      <MdBlock className="deleted-icon" />

                      {isMine
                        ? "You deleted this message"
                        : "This message was deleted"}
                    </div>
                  ) : isImage ? (
                    <ImageMessages
                      message={message}
                      imageGroup={imageGroup}
                      user={user}
                      contacts={contacts}
                      animatedStarIds={[]}
                      selectedMessages={selectedMessages}
                      getStatusIcon={getStatusIcon}
                      sendReaction={() => {}}
                      setReplyMessage={() => {}}
                      retryUpload={() => {}}
                      cancelUpload={() => {}}
                      onImageClick={openStarredImage}
                      onImageTouchStart={() => {}}
                      onImageTouchMove={() => {}}
                      onImageTouchEnd={() => {}}
                    />
                  ) : isPoll ? (
  <PollMessage
    message={message}
    currentUserId={user?._id}
    currentUser={user}
    selectionMode={selectedMessages.length > 0}
    readOnly
  />
) : (
  <div className="message-content">
    {message.text}
  </div>
)}

                  {!isImage && (
  <span className="message-time">
    <MdStar className="starred-icon" />

    {formatTime(message.createdAt)}

    {getStatusIcon(message)}
  </span>
)}

{/* VIEW VOTES */}
{isPoll && (() => {
  const hasVotes = (message.poll?.votes || []).length > 0;
  const isDisabled =
    !hasVotes || selectedMessages.length > 0;

  return (
    <div className="poll-view-votes-container">
      <button
        type="button"
        className={`poll-view-votes-button ${
          hasVotes ? "active" : "disabled"
        }`}
        disabled={isDisabled}
        onClick={(event) => {
          event.stopPropagation();

          if (!isDisabled) {
            setSelectedPollMessage(message);
          }
        }}
      >
        View votes
      </button>
    </div>
  );
})()}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <ImageViewer
        openRequest={imageViewerRequest}
        onOpenRequestHandled={() =>
          setImageViewerRequest(null)
        }
      />
      {selectedPollMessage && (
  <PollDetails
    message={selectedPollMessage}
    contacts={contacts}
    currentUser={user}
    onClose={() => setSelectedPollMessage(null)}
  />
)}
    </div>
  );
}

