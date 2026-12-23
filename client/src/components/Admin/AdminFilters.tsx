import { css } from "@emotion/css";
import Button from "components/common/Button";
import FormComponent from "components/common/FormComponent";
import { InputEl } from "components/common/Input";
import { SelectEl } from "components/common/Select";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

const AdminFilters: React.FC<{
  fields: (
    | "acceptPayments"
    | "name"
    | "title"
    | "isPublished"
    | "artistName"
    | "datePurchased"
    | "pricePaid"
    | "email"
    | "lastSubscription"
    | "allowMirloPromo"
    | "search"
    | "pledgeStatus"
    | "type"
  )[];
}> = ({ fields }) => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const [searchParams, setSearchParams] = useSearchParams();
  const { register, handleSubmit } = useForm({
    defaultValues: Object.fromEntries(searchParams),
  });

  const submitToSearchParams = (
    data?: string | string[][] | Record<string, string> | undefined
  ) => {
    let search = new URLSearchParams();

    if (data) {
      const o = Object.fromEntries(
        Object.entries(data).filter(
          ([_, v]) => v !== null && v !== "" && v !== undefined
        )
      );
      search = new URLSearchParams(o);
    }

    setSearchParams(search, { replace: true });
  };

  return (
    <form
      onSubmit={handleSubmit(submitToSearchParams)}
      className="flex flex-col"
    >
      <div
        className={css`
          display: flex;
          flex-wrap: wrap;
          align-items: center;

          > div {
            margin-right: 1rem;
          }
        `}
      >
        {fields.includes("acceptPayments") && (
          <FormComponent>
            <label htmlFor="admin-filter-acceptPayments">
              Accepts payments
            </label>
            <SelectEl
              id="admin-filter-acceptPayments"
              {...register("acceptPayments")}
            >
              <option value="">All</option>
              <option value="true">Can accept payments</option>
            </SelectEl>
          </FormComponent>
        )}
        {fields.includes("type") && (
          <FormComponent>
            <label htmlFor="admin-filter-type">{t("profileType")}</label>
            <SelectEl id="admin-filter-type" {...register("type")}>
              <option value="">{t("allProfileTypes")}</option>
              <option value="ARTIST">{t("profileTypeArtist")}</option>
              <option value="LABEL">{t("profileTypeLabel")}</option>
            </SelectEl>
          </FormComponent>
        )}
        {fields.includes("isPublished") && (
          <FormComponent>
            <label htmlFor="admin-filter-isPublished">Is published</label>
            <SelectEl
              id="admin-filter-isPublished"
              {...register("isPublished")}
            >
              <option value="">All</option>
              <option value="true">Is published</option>
            </SelectEl>
          </FormComponent>
        )}
        {fields.includes("artistName") && (
          <FormComponent>
            <label htmlFor="admin-filter-artistName">artist.name</label>
            <InputEl id="admin-filter-artistName" {...register("artistName")} />
          </FormComponent>
        )}
        {fields.includes("name") && (
          <FormComponent>
            <label htmlFor="admin-filter-name">name</label>
            <InputEl id="admin-filter-name" {...register("name")} />
          </FormComponent>
        )}
        {fields.includes("email") && (
          <FormComponent>
            <label htmlFor="admin-filter-email">email</label>
            <InputEl id="admin-filter-email" {...register("email")} />
          </FormComponent>
        )}
        {fields.includes("title") && (
          <FormComponent>
            <label htmlFor="admin-filter-title">title</label>
            <InputEl id="admin-filter-title" {...register("title")} />
          </FormComponent>
        )}
        {fields.includes("datePurchased") && (
          <FormComponent>
            <label htmlFor="admin-filter-datePurchased">Date filter</label>
            <SelectEl
              id="admin-filter-datePurchased"
              {...register("datePurchased")}
            >
              <option value="">All</option>
              <option value="thisMonth">Current month to date</option>
              <option value="previousMonth">Previous month</option>
              <option value="thisYear">Current year to date</option>
              <option value="lastYear">Last year</option>
            </SelectEl>
          </FormComponent>
        )}
        {fields.includes("lastSubscription") && (
          <FormComponent>
            <label htmlFor="admin-filter-lastSubscription">
              Last subscription
            </label>
            <SelectEl
              id="admin-filter-lastSubscription"
              {...register("lastSubscription")}
            >
              <option value="">All</option>
              <option value="thisMonth">Current month to date</option>
              <option value="previousMonth">Previous month</option>
              <option value="thisYear">Current year to date</option>
              <option value="lastYear">Last year</option>
            </SelectEl>
          </FormComponent>
        )}
        {fields.includes("pricePaid") && (
          <FormComponent>
            <label htmlFor="admin-filter-pricePaid">Price paid</label>
            <SelectEl id="admin-filter-pricePaid" {...register("pricePaid")}>
              <option value="">All</option>
              <option value="free">Free</option>
              <option value="paid">Paid</option>
            </SelectEl>
          </FormComponent>
        )}
        {fields.includes("search") && (
          <FormComponent>
            <label htmlFor="admin-filter-search">Search</label>
            <InputEl
              id="admin-filter-search"
              placeholder="Search..."
              {...register("search")}
            />
          </FormComponent>
        )}
        {fields.includes("pledgeStatus") && (
          <FormComponent>
            <label htmlFor="admin-filter-pledgeStatus">Pledge Status</label>
            <SelectEl
              id="admin-filter-pledgeStatus"
              {...register("pledgeStatus")}
            >
              <option value="">All</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="cancelled">Cancelled</option>
            </SelectEl>
          </FormComponent>
        )}
        <Button>Filter</Button>
      </div>
      {fields.includes("allowMirloPromo") && (
        <FormComponent direction="row">
          <InputEl
            id="input-allow-mirlo-promo"
            type="checkbox"
            aria-describedby="hint-allow-mirlo-promo"
            {...register("allowMirloPromo")}
          />
          <div className="flex flex-col">
            <label htmlFor="input-allow-mirlo-promo">
              {t("allowMirloPromoFilter")}
            </label>
            <small id="hint-allow-mirlo-promo">
              {t("allowMirloPromoFilterHint")}
            </small>
          </div>
        </FormComponent>
      )}
    </form>
  );
};

export default AdminFilters;
