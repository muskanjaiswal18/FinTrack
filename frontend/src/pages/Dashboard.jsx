import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  dashboardStyles,
  trendStyles,
  chartStyles,
} from "../assets/dummyStyles";
import {
  GAUGE_COLORS,
  COLORS,
  INCOME_CATEGORY_ICONS,
  EXPENSE_CATEGORY_ICONS,
} from "../assets/color";
import { useOutletContext } from "react-router-dom";
import {
  getTimeFrameRange,
  getPreviousTimeFrameRange,
  calculateData,
} from "../components/Helpers";
import axios from "axios";
import {
  ArrowDown,
  BarChart2,
  ChevronDown,
  TrendingUp as ProfitIcon,
  PieChart as PieChartIcon,
  ChevronUp,
  IndianRupee,
  PiggyBank,
  Plus,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import FinancialCard from "../components/FinancialCard";
import GaugeCard from "../components/GaugeCard";
import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import AddTransactionModal from "../components/Add";
import { API_BASE } from "../config";

const getAuthHeader = () => {
  const token =
    localStorage.getItem("token") || sessionStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// to convert date to ISO timeline
function toIsoWithClientTime(dateValue) {
  if (!dateValue) {
    return new Date().toISOString();
  }

  if (typeof dateValue === "string" && dateValue.length === 10) {
    const now = new Date();
    const hhmmss = now.toTimeString().slice(0, 8);
    const combined = new Date(`${dateValue}T${hhmmss}`);
    return combined.toISOString();
  }

  try {
    return new Date(dateValue).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

// Recharts' default pie label placement puts every label at the same
// fixed radius right at the slice edge with no spacing logic, so labels
// from adjacent (especially small) slices overlap each other. This
// custom renderer pushes labels outward along their slice's angle and
// draws a connector line back to the slice, which is the standard fix
// for label collisions in Recharts pie charts. Slices below 5% are
// skipped (the Legend below the chart still lists them) since there
// isn't enough angular room to place readable text without it running
// into its neighbors regardless of offset.
const PIE_LABEL_MIN_PERCENT = 0.05;

const renderPieLabel = (props) => {
  const { cx, cy, midAngle, outerRadius, percent, name } = props;
  if (percent < PIE_LABEL_MIN_PERCENT) return null;

  const RADIAN = Math.PI / 180;
  const radius = outerRadius + 22;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  const textAnchor = x > cx ? "start" : "end";

  return (
    <text
      x={x}
      y={y}
      textAnchor={textAnchor}
      dominantBaseline="central"
      className="text-xs fill-gray-600"
    >
      {`${name}: ${Math.round(percent * 100)}%`}
    </text>
  );
};

const renderPieLabelLine = (props) => {
  const { cx, cy, midAngle, outerRadius, percent } = props;
  if (percent < PIE_LABEL_MIN_PERCENT) return null;

  const RADIAN = Math.PI / 180;
  const innerPoint = {
    x: cx + outerRadius * Math.cos(-midAngle * RADIAN),
    y: cy + outerRadius * Math.sin(-midAngle * RADIAN),
  };
  const outerPoint = {
    x: cx + (outerRadius + 14) * Math.cos(-midAngle * RADIAN),
    y: cy + (outerRadius + 14) * Math.sin(-midAngle * RADIAN),
  };

  return (
    <path
      d={`M${innerPoint.x},${innerPoint.y}L${outerPoint.x},${outerPoint.y}`}
      stroke="#9ca3af"
      strokeWidth={1}
      fill="none"
    />
  );
};

// toISOString() converts to UTC first, so for any timezone ahead of UTC
// (e.g. IST, UTC+5:30) using it to default a date field could silently
// return YESTERDAY's date for several hours after local midnight — which
// then makes a transaction added "today" fall outside today's/this
// week's filtered view. This returns the date on the user's own clock.
const getLocalDateString = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const Dashboard = () => {
  //get refreshTransactions from the outlet context
  const {
    transactions: outletTransactions = [],
    timeFrame = "monthly",
    setTimeFrame = () => {},
    refreshTransactions,
  } = useOutletContext();

  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [overviewMeta, setOverviewMeta] = useState({});
  const [dashboardError, setDashboardError] = useState(null);
  const [showAllIncome, setShowAllIncome] = useState(false); //to toggle
  const [showAllExpense, setShowAllExpense] = useState(false);

  // Guards against out-of-order responses: only the most recently
  // *fired* dashboard-overview request is allowed to update state.
  // Without this, a slower earlier request can resolve after a newer
  // one and silently overwrite fresh data with stale/zeroed values.
  const overviewRequestId = useRef(0);

  const [newTransaction, setNewTransaction] = useState({
    date: getLocalDateString(),
    description: "",
    amount: "",
    type: "expense", //or income
    category: "Food",
  });

  const timeFrameRange = useMemo(
    () => getTimeFrameRange(timeFrame),
    [timeFrame],
  );
  const prevTimeFrameRange = useMemo(
    () => getPreviousTimeFrameRange(timeFrame),
    [timeFrame],
  );

  //function to check if a date is within the range
  const isDateInRange = (date, start, end) => {
    const transactionDate = new Date(date);
    const startDate = new Date(start);
    const endDate = new Date(end);
    transactionDate.setHours(0, 0, 0, 0);
    startDate.setHours(0, 0, 0, 0);
    endDate.setHours(23, 59, 59, 999);

    return transactionDate >= startDate && transactionDate <= endDate;
  };

  //to filter using date and time
  const filteredTransactions = useMemo(
    () =>
      (outletTransactions || []).filter((t) =>
        isDateInRange(t.date, timeFrameRange.start, timeFrameRange.end),
      ),
    [outletTransactions, timeFrameRange],
  );

  const prevFilteredTransactions = useMemo(
    () =>
      (outletTransactions || []).filter((t) =>
        isDateInRange(t.date, prevTimeFrameRange.start, prevTimeFrameRange.end),
      ),
    [outletTransactions, prevTimeFrameRange],
  );

  //calculate data
  const currentTimeFrameData = useMemo(() => {
    const data = calculateData(filteredTransactions);
    data.savings = data.income - data.expenses;
    return data;
  }, [filteredTransactions]);

  // "Total Balance" is meant to be the running all-time balance, not
  // scoped to the Daily/Weekly/Monthly selector — it was previously
  // bound to the time-frame-filtered totals, so switching to "Daily"
  // (or any period with no activity) incorrectly showed $0 even when
  // real transactions existed. Computed here from the full unfiltered
  // transaction list using the same calculateData helper.
  const allTimeData = useMemo(
    () => calculateData(outletTransactions || []),
    [outletTransactions],
  );

  const prevTimeFrameData = useMemo(() => {
    const data = calculateData(prevFilteredTransactions);
    data.savings = data.income - data.expenses;
    return data;
  }, [prevFilteredTransactions]);

  const displayIncome =
    timeFrame === "monthly" && typeof overviewMeta.monthlyIncome === "number"
      ? overviewMeta.monthlyIncome
      : currentTimeFrameData.income;

  const displayExpenses =
    timeFrame === "monthly" && typeof overviewMeta.monthlyExpense === "number"
      ? overviewMeta.monthlyExpense
      : currentTimeFrameData.expenses;

  const displaySavings =
    timeFrame === "monthly" && typeof overviewMeta.savings === "number"
      ? overviewMeta.savings
      : currentTimeFrameData.savings;

  //expense change percentage
  const hasPreviousPeriodData = prevFilteredTransactions.length > 0;

  const expenseChange = useMemo(() => {
    const prev = prevTimeFrameData.expenses;
    const curr = displayExpenses;
    if (!prev) {
      if (!curr) return 0;
      return 100;
    }
    return Math.round(((curr - prev) / prev) * 100);
  }, [prevTimeFrameData, displayExpenses]);

  //expense distribution
  const financialOverviewData = useMemo(() => {
    if (
      timeFrame === "monthly" &&
      overviewMeta.expenseDistribution &&
      Array.isArray(overviewMeta.expenseDistribution) &&
      overviewMeta.expenseDistribution.length > 0
    ) {
      return overviewMeta.expenseDistribution.map((d) => ({
        name: d.category,
        value: Math.round(Number(d.amount) || 0),
      }));
    }

    const categories = {};
    filteredTransactions.forEach((transaction) => {
      if (transaction.type === "expense") {
        categories[transaction.category] =
          (categories[transaction.category] || 0) + transaction.amount;
      }
    });

    return Object.keys(categories).map((category) => ({
      name: category,
      value: Math.round(categories[category]),
    }));
  }, [filteredTransactions, overviewMeta, timeFrame]);

  // build server-provided recent list
  const serverRecent = overviewMeta.recentTransactions || [];
  const serverRecentIncome = serverRecent
    .filter((t) => t.type === "income")
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  const serverRecentExpense = serverRecent
    .filter((t) => t.type === "expense")
    .sort((a, b) => new Date(b.date) - new Date(a.date));

  const incomeTransactions = useMemo(
    () =>
      filteredTransactions
        .filter((t) => t.type === "income")
        .sort((a, b) => new Date(b.date) - new Date(a.date)),
    [filteredTransactions],
  );

  const expenseTransactions = useMemo(
    () =>
      filteredTransactions
        .filter((t) => t.type === "expense")
        .sort((a, b) => new Date(b.date) - new Date(a.date)),
    [filteredTransactions],
  );

  const incomeListForDisplay =
    timeFrame === "monthly" && serverRecentIncome.length > 0
      ? serverRecentIncome
      : incomeTransactions;

  const expenseListForDisplay =
    timeFrame === "monthly" && serverRecentExpense.length > 0
      ? serverRecentExpense
      : expenseTransactions;

  const displayedIncome = showAllIncome
    ? incomeListForDisplay
    : incomeListForDisplay.slice(0, 3); //show 3 then a toggle button

  const displayedExpense = showAllExpense
    ? expenseListForDisplay
    : expenseListForDisplay.slice(0, 3);

  // fetch the server-side data
  const fetchDashboardOverview = async () => {
    // Stamp this call with a unique, increasing id. Only the response
    // matching the *latest* id is allowed to update state, so a slower
    // older request can never clobber a newer one.
    const requestId = ++overviewRequestId.current;

    try {
      setLoading(true);
      setDashboardError(null);
      const res = await axios.get(`${API_BASE}/dashboard`, {
        headers: getAuthHeader(),
      });

      // A newer request has since been fired — discard this stale result.
      if (requestId !== overviewRequestId.current) return;

      if (res?.data?.success) {
        const data = res.data.data;

        const recent = (data.recentTransactions || []).map((item) => {
          const typeFromServer =
            item.type || (item.category ? "expense" : "income");
          const amountNum = Number(item.amount) || 0;

          const isoDate = item.date
            ? new Date(item.date).toISOString()
            : item.createdAt
              ? new Date(item.createdAt).toISOString()
              : new Date().toISOString();

          return {
            id: item._id || item.id || Date.now() + Math.random(),
            date: isoDate,
            description:
              item.description ||
              item.note ||
              item.title ||
              (typeFromServer === "income"
                ? item.source || "Income"
                : item.category || "Expense"),
            amount: amountNum,
            type: typeFromServer,
            category:
              item.category ||
              (typeFromServer === "income" ? "Salary" : "Other"),
            raw: item,
          };
        });

        setOverviewMeta((prev) => ({
          ...prev,
          monthlyIncome: Number(data.monthlyIncome || 0),
          monthlyExpense: Number(data.monthlyExpense || 0),
          savings:
            typeof data.savings !== "undefined"
              ? Number(data.savings)
              : Number(data.monthlyIncome || 0) -
                Number(data.monthlyExpense || 0),
          savingsRate:
            typeof data.savingsRate !== "undefined" ? data.savingsRate : null,
          spendByCategory: data.spendByCategory || {},
          expenseDistribution: data.expenseDistribution || [],
          recentTransactions: recent,
        }));
      } else {
        console.warn("Dashboard endpoint returned success:false", res?.data);
        setDashboardError("Could not load dashboard data. Please refresh.");
      }
    } catch (err) {
      if (requestId !== overviewRequestId.current) return;
      console.error(
        "Failed to fetch dashboard overview:",
        err?.response || err.message || err,
      );
      setDashboardError(
        "Could not load dashboard data. Please check your connection and refresh.",
      );
    } finally {
      if (requestId === overviewRequestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardOverview();
  }, []);

  // Single source of truth for the gauges: derived directly from the same
  // displayIncome/displayExpenses/displaySavings values the summary cards
  // use, so gauges and cards can never disagree or race against each other.
  const gaugeData = useMemo(() => {
    const maxValues = {
      income: Math.max(displayIncome, 5000),
      expenses: Math.max(displayExpenses, 3000),
      savings: Math.max(Math.abs(displaySavings), 2000),
    };

    return [
      { name: "Income", value: displayIncome, max: maxValues.income },
      { name: "Spent", value: displayExpenses, max: maxValues.expenses },
      { name: "Savings", value: displaySavings, max: maxValues.savings },
    ];
  }, [displayIncome, displayExpenses, displaySavings]);

  // add/ edit or //delete
  const handleAddTransaction = async () => {
    if (!newTransaction.description || !newTransaction.amount) return;

    const payload = {
      date: toIsoWithClientTime(newTransaction.date),
      description: newTransaction.description,
      amount: parseFloat(newTransaction.amount),
      category: newTransaction.category,
    };

    try {
      setLoading(true);
      if (newTransaction.type === "income") {
        await axios.post(`${API_BASE}/income/add`, payload, {
          headers: getAuthHeader(),
        });
      } else {
        await axios.post(`${API_BASE}/expense/add`, payload, {
          headers: getAuthHeader(),
        });
      }
      await refreshTransactions();
      await fetchDashboardOverview();

      setNewTransaction({
        date: getLocalDateString(),
        description: "",
        amount: "",
        type: "expense",
        category: "Food",
      });
      setShowModal(false);
    } catch (err) {
      console.error(
        "Failed to add Transactions:",
        err?.response || err.message || err,
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={dashboardStyles.container}>
      {/* Header */}
      <div className={dashboardStyles.headerContainer}>
        <div className={dashboardStyles.headerContent}>
          <div>
            <h1 className={dashboardStyles.headerTitle}>Finance Dashboard</h1>
            <p className={dashboardStyles.headerSubtitle}>
              Track your income and expenses
            </p>
            {dashboardError && (
              <p className="text-sm text-red-500 mt-1">
                {dashboardError}{" "}
                <button
                  type="button"
                  onClick={fetchDashboardOverview}
                  className="underline"
                >
                  Retry
                </button>
              </p>
            )}
          </div>
          <button
            onClick={() => setShowModal(true)}
            className={dashboardStyles.addButton}
          >
            <Plus size={20} />
            Add Transaction
          </button>
        </div>

        <div className={dashboardStyles.timeFrameContainer}>
          <div className={dashboardStyles.timeFrameWrapper}>
            {["daily", "weekly", "monthly"].map((frame) => (
              <button
                key={frame}
                onClick={() => setTimeFrame(frame)}
                className={dashboardStyles.timeFrameButton(timeFrame === frame)}
              >
                {frame.charAt(0).toUpperCase() + frame.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={dashboardStyles.summaryGrid}>
        <FinancialCard
          icon={
            <div className={dashboardStyles.walletIconContainer}>
              <Wallet className=" w-5 h-5 text-teal-600" />
            </div>
          }
          label="Total Balance"
          value={`₹${Math.round(allTimeData.income - allTimeData.expenses).toLocaleString("en-IN")}`}
          additionalContent={
            <div className=" flex items-center gap-2 mt-2 text-sm">
              <span className={dashboardStyles.balanceBadge}>
                +₹{Math.round(allTimeData.income).toLocaleString("en-IN")}
              </span>
              <span className={dashboardStyles.expenseBadge}>
                -₹{Math.round(allTimeData.expenses).toLocaleString("en-IN")}
              </span>
            </div>
          }
        />

        <FinancialCard
          icon={
            <div className={dashboardStyles.arrowDownIconContainer}>
              <ArrowDown className=" w-5 h-5 text-orange-600" />
            </div>
          }
          label={`${timeFrameRange.label} Expenses`}
          value={`₹${Math.round(displayExpenses).toLocaleString("en-IN")}`}
          additionalContent={
            hasPreviousPeriodData ? (
              <div
                className={`mt-2 text-xs flex items-center gap-1 ${
                  expenseChange >= 0 ? trendStyles.positive : trendStyles.negative
                }`}
              >
                {expenseChange >= 0 ? (
                  <TrendingUp className=" w-4 h-4" />
                ) : (
                  <TrendingDown className=" w-4 h-4" />
                )}
                <span>
                  {Math.abs(expenseChange)}%{" "}
                  {expenseChange >= 0 ? "increase" : "decrease"} from{" "}
                  {prevTimeFrameRange.label}
                </span>
              </div>
            ) : (
              <div className="mt-2 text-xs flex items-center gap-1 text-gray-400">
                <span>No data from {prevTimeFrameRange.label.toLowerCase()} yet</span>
              </div>
            )
          }
        />

        <FinancialCard
          icon={
            <div className={dashboardStyles.piggyBankIconContainer}>
              <PiggyBank className=" w-5 h-5 text-cyan-600" />
            </div>
          }
          label={`${timeFrameRange.label} Savings`}
          value={`₹${Math.round(displaySavings).toLocaleString("en-IN")}`}
          additionalContent={
            <div className=" mt-2 text-xs text-cyan-600 flex items-center gap-2">
              <div className=" flex items-center gap-1">
                <BarChart2 className=" w-4 h-4" />
                <span>
                  {displayIncome > 0
                    ? Math.round((displaySavings / displayIncome) * 100)
                    : 0}
                  % of income
                </span>
              </div>

              {typeof overviewMeta.savingsRate === "number" && (
                <span
                  className={`px-2 py-1 rounded-full text-xs font-medium ${
                    overviewMeta.savingsRate < 0
                      ? trendStyles.negativeRate
                      : trendStyles.positiveRate
                  }`}
                >
                  {overviewMeta.savingsRate}%
                </span>
              )}
            </div>
          }
        />
      </div>

      {/* Gauges */}
      <div className={dashboardStyles.gaugeGrid}>
        {gaugeData.map((gauge) => (
          <GaugeCard
            key={gauge.name}
            gauge={gauge}
            colorInfo={GAUGE_COLORS[gauge.name]}
            timeFrameLabel={timeFrameRange.label}
          />
        ))}
      </div>

      {/* Expense distribution pie - Hidden on mobile */}
      <div className={dashboardStyles.pieChartContainer}>
        <div className={dashboardStyles.pieChartHeader}>
          <h3 className={dashboardStyles.pieChartTitle}>
            <PieChartIcon className="w-6 h-6 text-teal-500" />
            Expense Distribution
            <span className={dashboardStyles.listSubtitle}>
              {" "}
              ({timeFrameRange.label})
            </span>
          </h3>
        </div>

        <div className={dashboardStyles.pieChartHeight}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
            <PieChart className={chartStyles.pieChart}>
              <Pie
                data={financialOverviewData}
                cx="50%"
                cy="50%"
                innerRadius={70}
                outerRadius={110}
                paddingAngle={2}
                dataKey="value"
                label={renderPieLabel}
                labelLine={renderPieLabelLine}
                isAnimationActive={false}
              >
                {financialOverviewData.map((entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={COLORS[index % COLORS.length]}
                    stroke="#fff"
                    strokeWidth={2}
                  />
                ))}
              </Pie>
              <Tooltip
                formatter={(value) => [
                  `₹${Math.round(value).toLocaleString("en-IN")}`,
                  "Amount",
                ]}
                contentStyle={dashboardStyles.tooltipContent}
                itemStyle={dashboardStyles.tooltipItem}
              />
              <Legend
                layout="horizontal"
                verticalAlign="bottom"
                align="center"
                formatter={(v) => (
                  <span className={dashboardStyles.legendText}>{v}</span>
                )}
                iconSize={10}
                iconType="circle"
                wrapperStyle={dashboardStyles.legendWrapper}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className={dashboardStyles.listsGrid}>
        {/* Income Column */}
        <div className={dashboardStyles.listContainer}>
          <div className={dashboardStyles.listHeader}>
            <h3 className={dashboardStyles.listTitle}>
              <ProfitIcon className="w-6 h-6 text-green-500" /> Recent Income{" "}
              <span className={dashboardStyles.listSubtitle}>
                {" "}
                ({timeFrameRange.label})
              </span>
            </h3>
            <span className={dashboardStyles.incomeCountBadge}>
              {incomeListForDisplay.length} records
            </span>
          </div>

          <div className={dashboardStyles.transactionList}>
            {displayedIncome.map((transaction) => {
              const IconComponent =
                INCOME_CATEGORY_ICONS[transaction.category] ||
                INCOME_CATEGORY_ICONS.Other;
              return (
                <div
                  key={transaction.id}
                  className={dashboardStyles.incomeTransactionItem}
                >
                  <div className={dashboardStyles.transactionContent}>
                    <div className={dashboardStyles.incomeIconContainer}>
                      {IconComponent}
                    </div>
                    <div>
                      <p className={dashboardStyles.transactionDescription}>
                        {transaction.description}
                      </p>
                      <p className={dashboardStyles.transactionCategory}>
                        {transaction.category}
                      </p>
                    </div>
                  </div>
                  <div className={dashboardStyles.transactionAmount}>
                    <p className={dashboardStyles.incomeAmount}>
                      +₹{Math.abs(transaction.amount).toLocaleString("en-IN")}
                    </p>
                    <p className={dashboardStyles.transactionDate}>
                      {new Date(transaction.date).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              );
            })}

            {incomeListForDisplay.length === 0 && (
              <div className={dashboardStyles.emptyState}>
                <div
                  className={dashboardStyles.emptyIconContainer("bg-green-50")}
                >
                  <IndianRupee className="w-8 h-8 text-green-400" />
                </div>
                <p className={dashboardStyles.emptyText}>
                  No income transactions
                </p>
              </div>
            )}

            {incomeListForDisplay.length > 3 && (
              <div className={dashboardStyles.viewAllContainer}>
                <button
                  onClick={() => setShowAllIncome(!showAllIncome)}
                  className={dashboardStyles.viewAllButton}
                >
                  {showAllIncome ? (
                    <>
                      <ChevronUp className="w-5 h-5" />
                      Show Less
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-5 h-5" />
                      View All Income ({incomeListForDisplay.length})
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Expense Column */}
        <div className={dashboardStyles.listContainer}>
          <div className={dashboardStyles.listHeader}>
            <h3 className="text-lg md:text-xl lg:text-xl xl:text-xl font-bold text-gray-800 md:mt-3 mt-3 flex items-center gap-3">
              <ArrowDown className="w-6 h-6 text-orange-500" /> Recent Expenses{" "}
              <span className={dashboardStyles.listSubtitle}>
                {" "}
                ({timeFrameRange.label})
              </span>
            </h3>
            <span className={dashboardStyles.expenseCountBadge}>
              {expenseListForDisplay.length} records
            </span>
          </div>

          <div className={dashboardStyles.transactionList}>
            {displayedExpense.map((transaction) => {
              const IconComponent =
                EXPENSE_CATEGORY_ICONS[transaction.category] ||
                EXPENSE_CATEGORY_ICONS.Other;
              return (
                <div
                  key={transaction.id}
                  className={dashboardStyles.expenseTransactionItem}
                >
                  <div className={dashboardStyles.transactionContent}>
                    <div className={dashboardStyles.expenseIconContainer}>
                      {IconComponent}
                    </div>
                    <div>
                      <p className={dashboardStyles.transactionDescription}>
                        {transaction.description}
                      </p>
                      <p className={dashboardStyles.transactionCategory}>
                        {transaction.category}
                      </p>
                    </div>
                  </div>
                  <div className={dashboardStyles.transactionAmount}>
                    <p className={dashboardStyles.expenseAmount}>
                      -₹{Math.abs(transaction.amount).toLocaleString("en-IN")}
                    </p>
                    <p className={dashboardStyles.transactionDate}>
                      {new Date(transaction.date).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              );
            })}

            {expenseListForDisplay.length === 0 && (
              <div className={dashboardStyles.emptyState}>
                <div
                  className={dashboardStyles.emptyIconContainer("bg-orange-50")}
                >
                  <ShoppingCart className="w-8 h-8 text-orange-400" />
                </div>
                <p className={dashboardStyles.emptyText}>
                  No expense transactions
                </p>
              </div>
            )}

            {expenseListForDisplay.length > 3 && (
              <div className={dashboardStyles.viewAllContainer}>
                <button
                  onClick={() => setShowAllExpense(!showAllExpense)}
                  className={dashboardStyles.viewAllButton}
                >
                  {showAllExpense ? (
                    <>
                      <ChevronUp className="w-5 h-5" />
                      Show Less
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-5 h-5" />
                      View All Expenses ({expenseListForDisplay.length})
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <AddTransactionModal
        showModal={showModal}
        setShowModal={setShowModal}
        newTransaction={newTransaction}
        setNewTransaction={setNewTransaction}
        handleAddTransaction={handleAddTransaction}
        loading={loading}
      />
    </div>
  );
};

export default Dashboard;