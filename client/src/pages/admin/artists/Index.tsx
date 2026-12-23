import AdminFilters from "components/Admin/AdminFilters";
import Table from "components/common/Table";
import React from "react";
import { useTranslation } from "react-i18next";
import { FaCheck } from "react-icons/fa";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "services/api";
import { getArtistManageUrl, getArtistUrl } from "utils/artist";
import usePagination from "utils/usePagination";

interface AdminArtist extends Artist {
  user: User;
}

const pageSize = 100;

export const Index: React.FC = () => {
  const { t } = useTranslation("translation", { keyPrefix: "admin" });
  const navigate = useNavigate();
  const [results, setResults] = React.useState<AdminArtist[]>([]);
  const [openModal, setOpenModal] = React.useState(false);
  const [total, setTotal] = React.useState<number>();
  const [searchParams] = useSearchParams();
  const { page, PaginationComponent } = usePagination({ pageSize });

  const callback = React.useCallback(async () => {
    const params =
      new URLSearchParams(searchParams.toString()) || new URLSearchParams();
    if (params) {
      params.append("orderBy", "createdAt");
    }
    params.set("skip", `${pageSize * page}`);
    params.set("take", `${pageSize}`);
    const { results, total: totalResults } = await api.getMany<AdminArtist>(
      `admin/artists?${params.toString()}`
    );
    setTotal(totalResults);
    setResults(results);
  }, [searchParams, page]);

  React.useEffect(() => {
    callback();
  }, [callback]);

  return (
    <>
      <h2>Artists</h2>
      <AdminFilters fields={["name", "email", "type", "acceptPayments"]} />
      <h3>Total results: {total}</h3>
      {results.length > 0 && (
        <Table>
          <thead>
            <tr>
              <th />
              <th>Name</th>
              <th>User</th>
              <th>Can accept payments</th>
              <th>Created date</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {results.map((artist, index) => (
              <tr key={artist.id}>
                <td>{index + 1}</td>
                <td>
                  <Link to={getArtistUrl(artist)}>{artist.name}</Link> (id:{" "}
                  {artist.id})
                </td>
                <td>
                  {artist.user.email} (userId: {artist.userId})
                </td>
                <td>{artist.user.stripeAccountId ? <FaCheck /> : ""}</td>
                <td>{artist.createdAt}</td>
                <td className="whitespace-nowrap">
                  <div className="flex gap-2 justify-end">
                    <Link to={getArtistUrl(artist)}>{t("publicPage")}</Link>
                    <Link to={getArtistManageUrl(artist.id)}>
                      {t("managePage")}
                    </Link>
                    <Link to={`/admin/content/artists/${artist.id}`}>
                      {t("adminPage")}
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {/* <LoadingButton /> */}
      <PaginationComponent amount={results.length} total={total} />
    </>
  );
};

export default Index;
