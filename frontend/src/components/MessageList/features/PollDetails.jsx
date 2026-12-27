
import React, { useEffect, useRef } from "react";
import {
  MdArrowBack,
  MdBarChart,
  MdStar,
} from "react-icons/md";

import "./PollDetails.css";

export default function PollDetails({
  message,
  contacts = [],
  currentUser,
  onClose,
}) {
  const historyActiveRef = useRef(false);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);

  onCloseRef.current = onClose;

  const poll = message?.poll;

/* ================= MOBILE BACK NAVIGATION ================= */

useEffect(() => {
  if (!window.matchMedia("(max-width: 700px)").matches) {
    return;
  }

  const currentState = window.history.state || {};

  // Preserve the current chat history entry.
  window.history.replaceState(
    {
      ...currentState,
      __pollDetailsReturn: true,
    },
    ""
  );

  // Create a separate history entry for Poll Details.
  window.history.pushState(
    {
      ...currentState,
      __pollDetails: true,
    },
    ""
  );

  historyActiveRef.current = true;

  const handlePopState = (event) => {
    if (!historyActiveRef.current) return;

    historyActiveRef.current = false;
    closingRef.current = false;

    if (event.state?.__pollDetailsReturn) {
      const {
        __pollDetailsReturn,
        ...rest
      } = event.state;

      window.history.replaceState(rest, "");
    }

    onCloseRef.current?.();
  };

  window.addEventListener("popstate", handlePopState);

  return () => {
    window.removeEventListener("popstate", handlePopState);
  };
}, []);

  /* ================= CLOSE ================= */

  const handleClose = () => {
    if (historyActiveRef.current) {
      if (closingRef.current) return;

      closingRef.current = true;
      window.history.back();
      return;
    }

    onCloseRef.current?.();
  };

  /* ================= ESCAPE KEY ================= */

  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        handleClose();
      }
    };

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  if (!poll) return null;

  const getId = (value) => {
    if (!value) return "";
    return String(value._id || value);
  };

  const votes = poll.votes || [];
  const options = poll.options || [];

  const getOptionVoters = (optionId) => {
    return votes.filter((vote) =>
      (vote.optionIds || []).some(
        (id) => getId(id) === getId(optionId)
      )
    );
  };

  /* ================= VOTER IDENTITY ================= */

  const getVoterInfo = (voter) => {
    const voterId = getId(voter);

    if (
      voterId &&
      voterId === getId(currentUser?._id)
    ) {
      return {
        name: "You",
        email: "",
        isSavedContact: false,
      };
    }

    const contact = contacts.find(
      (item) => getId(item._id) === voterId
    );

    if (contact) {
      return {
        name:
          contact.contactName ||
          contact.officialName ||
          voter?.email ||
          "Unknown",
        email: voter?.email || contact.email || "",
        isSavedContact: true,
      };
    }

    // Unsaved contacts must never display their profile name.
    return {
      name: voter?.email || "Unknown",
      email: "",
      isSavedContact: false,
    };
  };

  /* ================= VOTING TIME ================= */

  const getOptionVoteTime = (vote, optionId) => {
    const timestamps = vote.optionVotedAt || [];

    const entry = timestamps.find(
      (item) => getId(item.optionId) === getId(optionId)
    );

    if (!entry?.votedAt) return "";

    const date = new Date(entry.votedAt);

    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getInitial = (name) => {
    return name?.trim()?.charAt(0)?.toUpperCase() || "?";
  };

  return (
    <div
      className="poll-details-backdrop"
      onClick={(event) => event.stopPropagation()}
    >
      <div
        className="poll-details"
        role="dialog"
        aria-modal="true"
        aria-labelledby="poll-details-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="poll-details-header">
          <button
            type="button"
            className="poll-details-back"
            onClick={handleClose}
            aria-label="Back to chat"
          >
            <MdArrowBack />
          </button>

          <div className="poll-details-heading">
            <MdBarChart />
            <h3 id="poll-details-title">Poll details</h3>
          </div>
        </header>

        <main className="poll-details-body">
          <section className="poll-details-question">
            <h4>{poll.question}</h4>
          </section>

          {options.map((option) => {
            const optionId = getId(option._id);
            const optionVoters = getOptionVoters(optionId);

            return (
              <section
                className="poll-details-option"
                key={optionId}
              >
                <div className="poll-details-option-heading">
  <span className="poll-details-option-name">
    {option.text}
  </span>

  <span className="poll-details-option-vote-count">
    <MdStar />
    <span>{optionVoters.length}</span>
  </span>
</div>

                {poll.hideVoterNames ? (
                  <div className="poll-details-private">
                    Voter names are hidden for this poll.
                  </div>
                ) : optionVoters.length === 0 ? (
                  <div className="poll-details-empty">
                    No votes yet
                  </div>
                ) : (
                  <div className="poll-details-voters">
                    {optionVoters.map((vote, index) => {
                      const voter =
                        vote.user && typeof vote.user === "object"
                          ? vote.user
                          : null;

                      const voterId = getId(vote.user) || index;
                      const voterInfo = getVoterInfo(voter || vote.user);
                      const name = voterInfo.name;
                      const voteTime = getOptionVoteTime(
                        vote,
                        optionId
                      );

                      return (
                        <div
                          className="poll-details-voter"
                          key={`${voterId}-${optionId}`}
                        >
                          {voter?.avatar ? (
                            <img
                              src={voter.avatar}
                              alt=""
                              className="poll-details-avatar"
                            />
                          ) : (
                            <div className="poll-details-avatar poll-details-avatar-fallback">
                              {getInitial(name)}
                            </div>
                          )}

                          <div className="poll-details-voter-info">
                            <span className="poll-details-voter-name">
                              {name}
                            </span>

                            {voterInfo.isSavedContact &&
                              voterInfo.email && (
                                <span className="poll-details-voter-email">
                                  {voterInfo.email}
                                </span>
                              )}
                          </div>

                          {voteTime && (
                            <span className="poll-details-voter-time">
                              {voteTime}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </main>
      </div>
    </div>
  );
}

