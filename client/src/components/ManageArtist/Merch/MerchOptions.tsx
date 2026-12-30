import { css } from "@emotion/css";
import { useQuery } from "@tanstack/react-query";
import { ArtistButton } from "components/Artist/ArtistButtons";
import FormCheckbox from "components/common/FormCheckbox";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { queryManagedMerch } from "queries";
import React from "react";
import {
  FormProvider,
  useFieldArray,
  useForm,
  useFormContext,
} from "react-hook-form";
import { useTranslation } from "react-i18next";
import { FaPen, FaPlus, FaTrash } from "react-icons/fa";
import { useParams } from "react-router-dom";
import api from "services/api";
import { useSnackbar } from "state/SnackbarContext";

import DashedList from "./DashedList";
import { toQuantityOrNull } from "./merchQuantity";

type OptionTypesForm = {
  optionTypes: Partial<MerchOptionType>[];
};

const OptionType: React.FC<{
  optionType: Partial<MerchOptionType>;
  index: number;
  isEditing: boolean;
  deleteOptionType: () => void;
}> = ({ optionType, isEditing, index, deleteOptionType }) => {
  const { t } = useTranslation("translation", { keyPrefix: "manageMerch" });

  const { control, register } = useFormContext();

  const {
    fields: options,
    append,
    remove,
  } = useFieldArray({
    control: control,
    name: `optionTypes.${index}.options`,
  });

  const idPrefix = `input-option-${index}`;
  const valueIdPrefix = `${idPrefix}-value`;
  const optionNameId = `${idPrefix}-name`;
  const valueNameId = `${valueIdPrefix}-name`;
  const valueAdditionalPriceId = `${valueIdPrefix}-additional-price`;
  const valueQuantityId = `${valueIdPrefix}-quantity`;

  return (
    <li>
      {isEditing && (
        <div
          className={css`
            width: 100%;
            display: flex;
            justify-content: space-between;

            > div {
              display: inline-block;
              margin-right: 1rem;
            }
          `}
        >
          <FormComponent>
            <label htmlFor={optionNameId}>{t("optionType")}</label>
            <InputEl
              id={optionNameId}
              {...register(`optionTypes.${index}.optionName`)}
            />
            <FormCheckbox
              idPrefix={`${idPrefix}-`}
              keyName={`optionTypes.${index}.required`}
              description={t("categoryIsRequired")}
              hint={t("categoryIsRequiredHint") ?? undefined}
            />
          </FormComponent>
          <FormComponent
            className={css`
              width: 100%;

              label {
                display: block;
              }
            `}
          >
            <label>{t("optionSubTypes")}</label>
            {options.map((o, optionIndex) => (
              <div
                className={css`
                  display: flex;
                  gap: 1rem;
                `}
                key={o.id}
              >
                <FormComponent>
                  <label htmlFor={valueNameId}>{t("subtypeName")}</label>
                  <InputEl
                    id={valueNameId}
                    {...register(
                      `optionTypes.${index}.options.${optionIndex}.name`
                    )}
                    required
                  />
                </FormComponent>
                <FormComponent>
                  <label htmlFor={valueAdditionalPriceId}>
                    {t("additionalPrice")}
                  </label>
                  <InputEl
                    id={valueAdditionalPriceId}
                    {...register(
                      `optionTypes.${index}.options.${optionIndex}.additionalPrice`
                    )}
                    step={0.01}
                    min={0}
                    type="number"
                  />
                </FormComponent>
                <FormComponent>
                  <label htmlFor={valueQuantityId}>{t("quantity")}</label>
                  <InputEl
                    id={valueQuantityId}
                    {...register(
                      `optionTypes.${index}.options.${optionIndex}.quantityRemaining`
                    )}
                    step={1}
                    min={0}
                    type="number"
                  />
                </FormComponent>
                <ArtistButton
                  type="button"
                  startIcon={<FaTrash />}
                  onClick={() => remove(optionIndex)}
                />
              </div>
            ))}
            <div
              className={css`
                display: flex;
                gap: 0.5rem;
              `}
            >
              <ArtistButton
                wrap
                onClick={() => {
                  append("");
                }}
                type="button"
                size="compact"
                startIcon={<FaPlus />}
                variant="dashed"
              >
                {t("addNewOptionSubType")}
              </ArtistButton>
              <ArtistButton
                type="button"
                onClick={() => {
                  deleteOptionType();
                }}
                startIcon={<FaTrash />}
              >
                {t("deleteCategory")}
              </ArtistButton>
            </div>
          </FormComponent>
        </div>
      )}
      {!isEditing && (
        <>
          <em>
            {optionType.required === false
              ? t("optionalCategoryName", { name: optionType.optionName })
              : optionType.optionName}
          </em>
          {optionType.options
            ?.map((o) =>
              o.additionalPrice ? `${o.name} (${o.additionalPrice})` : o.name
            )
            .join(", ")}
        </>
      )}
    </li>
  );
};

export const MERCH_OPTIONS_ID = "merch-options";

const MerchOptions: React.FC<{}> = () => {
  const { merchId: merchParamId } = useParams();
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => {
    if (window.location.hash === `#${MERCH_OPTIONS_ID}`) {
      headingRef.current?.scrollIntoView();
    }
  }, []);
  const { t } = useTranslation("translation", { keyPrefix: "manageMerch" });
  const [isEditing, setIsEditing] = React.useState(false);
  const snackbar = useSnackbar();
  const { data: merch } = useQuery(queryManagedMerch(merchParamId ?? ""));

  const methods = useForm<OptionTypesForm>({
    defaultValues: {
      optionTypes: merch?.optionTypes?.map((ot) => ({
        ...ot,
        options: ot.options?.map((o) => ({
          ...o,
          additionalPrice: o.additionalPrice / 100,
        })),
      })),
    },
  });

  const {
    fields,
    append,
    remove: deleteOptionType,
  } = useFieldArray({
    control: methods.control,
    name: `optionTypes`,
  });

  const update = React.useCallback(
    async (newOptionTypes: OptionTypesForm) => {
      const packet = newOptionTypes.optionTypes.map((ot) => ({
        ...ot,
        options: ot.options?.map((o) => ({
          ...o,
          quantityRemaining: toQuantityOrNull(o.quantityRemaining),
          additionalPrice: o.additionalPrice * 100,
        })),
      }));
      try {
        await api.put(`manage/merch/${merchParamId}/optionTypes`, packet);
        snackbar(t("merchOptionsUpdated"), { type: "success" });
      } catch (e) {
        console.error("e", e);
        snackbar(t("problemUpdatingMerchOptions"), { type: "warning" });
      }
    },
    [merchParamId]
  );

  return (
    <>
      <h2
        id={MERCH_OPTIONS_ID}
        ref={headingRef}
        className={css`
          margin-top: 3rem;
        `}
      >
        {t("merchOptionsTitle")}
      </h2>
      <p>{t("merchOptionsExplainer")}</p>
      <form
        onSubmit={methods.handleSubmit(update)}
        className={css`
          width: 100%;
          margin-top: 0.75rem;
        `}
      >
        <FormProvider {...methods}>
          <DashedList>
            {fields?.map((optionType, index) => (
              <OptionType
                optionType={optionType}
                key={optionType.id}
                isEditing={isEditing}
                index={index}
                deleteOptionType={() => deleteOptionType(index)}
              />
            ))}
          </DashedList>
        </FormProvider>
        <div
          className={css`
            margin-top: 1rem;
            display: flex;
            justify-content: space-between;
          `}
        >
          {!isEditing && (
            <ArtistButton
              startIcon={<FaPen />}
              onClick={() => setIsEditing(true)}
            >
              {t("edit")}
            </ArtistButton>
          )}
          {isEditing && (
            <>
              <ArtistButton
                wrap
                onClick={() => {
                  append({ optionName: "", required: true });
                }}
                type="button"
                size="compact"
                startIcon={<FaPlus />}
                variant="dashed"
              >
                {t("addNewMerchOption")}
              </ArtistButton>
              <ArtistButton>{t("saveOptions")}</ArtistButton>
            </>
          )}
        </div>
      </form>
    </>
  );
};

export default MerchOptions;
