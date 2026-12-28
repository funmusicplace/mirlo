import AdminFilters from "components/Admin/AdminFilters";
import Money from "components/common/Money";
import Table from "components/common/Table";
import React from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import api from "services/api";
import { getArtistUrl, getFundraiserUrl } from "utils/artist";
import usePagination from "utils/usePagination";

const pageSize = 100;

type AdminFundraiser = Fundraiser & { artist?: Artist };

export const Index: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const [results, setResults] = React.useState<AdminFundraiser[]>([]);
  const [total, setTotal] = React.useState<number>();
  const [searchParams] = useSearchParams();
  const { page, PaginationComponent } = usePagination({ pageSize });

  const callback = React.useCallback(async () => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("skip", `${pageSize * page}`);
    params.set("take", `${pageSize}`);
    const { results, total: totalResults } = await api.getMany<AdminFundraiser>(
      `admin/fundraisers?${params.toString()}`
    );
    setTotal(totalResults);
    setResults(results);
  }, [searchParams, page]);

  React.useEffect(() => {
    callback();
  }, [callback]);

  return (
    <>
      <h2>{t("fundraisers")}</h2>
      <AdminFilters fields={["name", "artistName"]} />
      <h3>Total results: {total}</h3>
      {results.length > 0 && (
        <Table>
          <thead>
            <tr>
              <th />
              <th>{t("title")}</th>
              <th>Artist</th>
              <th>{t("fundraiserGoal")}</th>
              <th>{t("fundraiserStatus")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {results.map((fundraiser, index) => (
              <tr key={fundraiser.id}>
                <td>{index + 1}</td>
                <td>{fundraiser.name}</td>
                <td>
                  {fundraiser.artist && (
                    <Link to={getArtistUrl(fundraiser.artist)}>
                      {fundraiser.artist.name}
                    </Link>
                  )}
                </td>
                <td>
                  <Money
                    amount={fundraiser.goalAmount / 100}
                    currency={fundraiser.artist?.user?.currency}
                  />
                </td>
                <td>{fundraiser.status}</td>
                <td className="whitespace-nowrap">
                  {fundraiser.artist && (
                    <div className="flex gap-2 justify-end">
                      <Link
                        to={getFundraiserUrl(fundraiser.artist, fundraiser)}
                      >
                        {t("publicPage")}
                      </Link>
                      <Link
                        to={`/manage/artists/${fundraiser.artist.id}/fundraisers/${fundraiser.id}`}
                      >
                        {t("managePage")}
                      </Link>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <PaginationComponent amount={results.length} total={total} />
    </>
  );
};

export default Index;
