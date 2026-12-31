import { useEffect, useRef, useState } from "react";
import Parse from "parse";
import ModalUi from "../../primitives/ModalUi";
import { EmailBody } from "./EmailBody";
import {
  contractDocument,
  defaultMailBody,
  defaultMailSubject,
  sendEmailToSigners
} from "../../constant/Utils";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import SendEmailVerification from "./SendEmailVerification";
import { useSelector } from "react-redux";
import Tooltip from "../../primitives/Tooltip";

const statusMap = {
  success: "success",
  "quota-reached": "quotareached",
};
function CustomizeMail(props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { userInfo } = useSelector((state) => state.user);
  const [isCustomize, setIsCustomize] = useState(false);
  const [isReset, setIsReset] = useState(false);
  const [isLoader, setIsLoader] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [enableCompletionMail, setEnableCompletionMail] = useState(true);
  const [isLoadingCompletionMail, setIsLoadingCompletionMail] = useState(false);
  const [isSavingCompletionMail, setIsSavingCompletionMail] = useState(false);
  const completionMailSaveRef = useRef(Promise.resolve());

  useEffect(() => {
    if (!props?.isMailModal) return undefined;

    let isMounted = true;
    setEnableCompletionMail(userInfo?.EnableCompletionMail !== false);
    if (!props?.documentId) {
      setIsLoadingCompletionMail(false);
      return () => {
        isMounted = false;
      };
    }

    setIsLoadingCompletionMail(true);
    contractDocument(props.documentId).then((documentData) => {
      if (isMounted) {
        const document = Array.isArray(documentData) ? documentData[0] : null;
        setEnableCompletionMail(document?.EnableCompletionMail === true);
      }
      if (isMounted) setIsLoadingCompletionMail(false);
    });

    return () => {
      isMounted = false;
    };
  }, [props?.isMailModal, props?.documentId, userInfo?.EnableCompletionMail]);

  const handleCompletionMailChange = async (event) => {
    const nextValue = event.target.checked;
    const previousValue = enableCompletionMail;
    setEnableCompletionMail(nextValue);
    if (!props?.documentId) return;

    setIsSavingCompletionMail(true);
    const savePromise = (async () => {
      try {
        const document = new Parse.Object("contracts_Document");
        document.id = props.documentId;
        document.set("EnableCompletionMail", nextValue);
        await document.save();
      } catch (error) {
        setEnableCompletionMail(previousValue);
        throw error;
      } finally {
        setIsSavingCompletionMail(false);
      }
    })();
    completionMailSaveRef.current = savePromise;
    try {
      await savePromise;
    } catch (error) {
      alert(error?.message || t("something-went-wrong-mssg"));
    } finally {
      if (completionMailSaveRef.current === savePromise) {
        completionMailSaveRef.current = Promise.resolve();
      }
    }
  };

  const handleCloseSendmailModal = () => {
    if (props?.handleClose) {
      props?.handleClose();
      return;
    }
    props?.setIsMailModal(false);
    navigate("/report/1MwEuxLEkF");
  };

  const handleEmailSendToSigners = async () => {
    setIsLoader(true);
    try {
      await completionMailSaveRef.current;
      const documentData = await contractDocument(props?.documentId);
      if (documentData && documentData?.length > 0) {
        documentData[0].EnableCompletionMail = enableCompletionMail;
        documentData[0].IsSendMail = true;
        documentData[0].SendMail = true;
        props?.setDocumentDetails && props?.setDocumentDetails(documentData[0]);
        if (
          documentData?.[0]?.SendinOrder &&
          documentData?.[0]?.SendinOrder === true
        ) {
          const ownerEmail = documentData[0].ExtUserPtr.Email;
          const ownerDetails = documentData[0].Signers.find(
            (x) => x.Email === ownerEmail
          );
          props?.setCurrUserId && props?.setCurrUserId(ownerDetails?.objectId);
        }
        const customMail = {
          body:
            props?.emailEditorType === "basic"
              ? props?.customizeMail?.body?.basic
              : props?.customizeMail?.body?.advanced,
          subject: props?.customizeMail?.subject
        };
        //function is used to send email to signers for sign the document
        const mailRes = await sendEmailToSigners(
          documentData,
          props?.signerList,
          customMail,
          props?.defaultMail,
          isCustomize,
        );
        if (mailRes?.status === "email-not-verified") {
          setNeedsVerification(true);
          setIsEmailVerified(false);
          return;
        }
        props?.setIsMailModal(false);
        props?.setIsSend(true);
        props?.setMailStatus(statusMap[mailRes?.status] ?? "failed");
      } else {
        alert(t("something-went-wrong-mssg"));
      }
    } catch (error) {
      console.error("Error sending document emails:", error);
      alert(error.message || t("something-went-wrong-mssg"));
    } finally {
      setIsLoader(false);
    }
  };

  const handleReset = () => {
    setIsReset(true);
    props?.setCustomizeMail({
      subject: defaultMailSubject,
      body: { basic: defaultMailBody, advanced: defaultMailBody }
    });
  };
  const onChangeSubject = (value) => {
    setIsReset(false);
    props?.setCustomizeMail((prev) => ({ ...prev, subject: value }));
  };

  const onChangeBody = (newValue, changedType) => {
    setIsReset(false);
    props?.setCustomizeMail((prev) => ({
      ...prev,
      body: { ...prev.body, [changedType]: newValue }
    }));
  };
  const handleSwitch = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const editor = props?.emailEditorType === "basic" ? "advanced" : "basic";
    props.setEmailEditorType(editor);
  };

  return (
    <>
      <ModalUi
        isOpen={props?.isMailModal}
        title={t("send-mail")}
        isLoader={isLoader}
        handleClose={() => {
          if (!isLoader) handleCloseSendmailModal();
        }}
      >
        <div className="max-h-96 overflow-y-scroll scroll-hide p-[20px] text-base-content">
          {needsVerification ? (
            <SendEmailVerification
              onVerified={() => {
                setNeedsVerification(false);
                setIsEmailVerified(true);
              }}
            />
          ) : (
            <>
              {isEmailVerified && (
                <p role="status" className="mb-2">
                  {t("Email-verified-alert-1")}
                </p>
              )}
              {!isCustomize && <span>{t("placeholder-alert-3")}</span>}
              <div className="mt-4 mb-3 flex w-full items-center gap-3 rounded-2xl bg-base-100 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <i
                      className="fa-light fa-envelope text-xl"
                      aria-hidden="true"
                    ></i>
                  </span>
                  <div>
                    <p className="flex items-center gap-1 font-semibold">
                      {t("send-completion-mail")}
                      <Tooltip
                        id="completion-email-help-tooltip"
                        message={t("completion-email-help")}
                      />
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  className="op-toggle shrink-0 checked:[--tglbg:#3368ff] transition-all checked:text-white"
                  aria-label={t("send-completion-mail")}
                  checked={enableCompletionMail}
                  disabled={
                    isLoadingCompletionMail ||
                    isSavingCompletionMail ||
                    isLoader
                  }
                  onChange={handleCompletionMailChange}
                />
              </div>
              {
                  isCustomize && (
                    <>
                      <EmailBody
                        requestBody={props?.customizeMail?.body}
                        requestSubject={props?.customizeMail?.subject}
                        onChangeBody={onChangeBody}
                        onChangeSubject={onChangeSubject}
                        isReset={isReset}
                        handleSwitch={handleSwitch}
                        emailEditorType={props.emailEditorType}
                      />
                      <div
                        className="flex justify-end items-center gap-1 mt-2 op-link op-link-primary"
                        onClick={() => handleReset()}
                      >
                        <span>{t("reset-to-default")}</span>
                      </div>
                    </>
                  )
              }
              <div className="flex flex-row items-center gap-2 md:gap-6 mt-2">
                <div className="flex flex-row gap-2">
                  <button
                    onClick={() => handleEmailSendToSigners()}
                    disabled={isLoader || isLoadingCompletionMail}
                    className="op-btn op-btn-primary font-[500] text-sm shadow"
                  >
                    {t("send")}
                  </button>
                  {isCustomize && (
                    <button
                      onClick={() => setIsCustomize(false)}
                      className="op-btn op-btn-ghost font-[500] text-sm"
                    >
                      {t("close")}
                    </button>
                  )}
                </div>
                {
                    !isCustomize && (
                      <span
                        className="op-link op-link-accent text-sm"
                        onClick={() => setIsCustomize(true)}
                      >
                        {t("customize-email")}
                      </span>
                    )
                }
              </div>

              <div className="flex justify-center items-center mt-3">
                <span className="h-[1px] w-[20%] bg-[#ccc]"></span>
                <span className="ml-[5px] mr-[5px]">{t("or")}</span>
                <span className="h-[1px] w-[20%] bg-[#ccc]"></span>
              </div>
              <div className="my-3">{props?.handleShareList()}</div>
              <p id="copyUrl" ref={props?.copyUrlRef} className="hidden"></p>
            </>
          )}
        </div>
      </ModalUi>
    </>
  );
}

export default CustomizeMail;
